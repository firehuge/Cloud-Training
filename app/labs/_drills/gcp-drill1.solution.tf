terraform {
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 8.0"
    }
  }
}

# On real Google Cloud you also set project here, or in the GOOGLE_PROJECT variable.
provider "google" {
  region = "us-central1"
  zone   = "us-central1-a"
}

# This site is broken in three ways. The lab text helps you find them one at a time.

resource "google_compute_network" "main" {
  name                    = "vpc-drill-gcp1"
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "web" {
  name          = "drill-gcp1-web"
  network       = google_compute_network.main.id
  region        = "us-central1"
  ip_cidr_range = "10.60.1.0/24"
}

# ---------- firewall ----------
# The load balancer and its health checks reach the servers from Google's own addresses.
resource "google_compute_firewall" "web" {
  name          = "allow-lb"
  network       = google_compute_network.main.name
  source_ranges = ["35.191.0.0/16", "130.211.0.0/22"]
  target_tags   = ["web"]

  allow {
    protocol = "tcp"
    ports    = ["80"]
  }
}

resource "google_compute_firewall" "ssh" {
  name          = "allow-ssh"
  network       = google_compute_network.main.name
  source_ranges = ["35.235.240.0/20"]
  target_tags   = ["web"]

  allow {
    protocol = "tcp"
    ports    = ["22"]
  }
}

# ---------- two web servers without public addresses ----------
resource "google_compute_instance" "web1" {
  name         = "vm-web1"
  machine_type = "e2-small"
  zone         = "us-central1-a"
  tags         = ["web"]

  boot_disk {
    initialize_params {
      image = "debian-cloud/debian-12"
    }
  }

  network_interface {
    subnetwork = google_compute_subnetwork.web.id
  }

  metadata_startup_script = <<-EOT
    #!/bin/bash
    apt-get update && apt-get install -y nginx
    echo "<h1>Shop</h1><p>Served by $(hostname)</p>" > /var/www/html/index.html
  EOT
}

resource "google_compute_instance" "web2" {
  name         = "vm-web2"
  machine_type = "e2-small"
  zone         = "us-central1-a"
  tags         = ["web"]

  boot_disk {
    initialize_params {
      image = "debian-cloud/debian-12"
    }
  }

  network_interface {
    subnetwork = google_compute_subnetwork.web.id
  }

  metadata_startup_script = <<-EOT
    #!/bin/bash
    apt-get update && apt-get install -y nginx
    echo "<h1>Shop</h1><p>Served by $(hostname)</p>" > /var/www/html/index.html
  EOT
}

# ---------- load balancer, from the back to the front ----------
# A network endpoint group (NEG) is the list of servers.
resource "google_compute_network_endpoint_group" "web" {
  name         = "neg-drill-gcp1"
  network      = google_compute_network.main.id
  subnetwork   = google_compute_subnetwork.web.id
  default_port = 80
  zone         = "us-central1-a"
}

resource "google_compute_network_endpoint" "web1" {
  network_endpoint_group = google_compute_network_endpoint_group.web.name
  zone                   = "us-central1-a"
  instance               = google_compute_instance.web1.name
  ip_address             = google_compute_instance.web1.network_interface[0].network_ip
  port                   = 80
}

resource "google_compute_network_endpoint" "web2" {
  network_endpoint_group = google_compute_network_endpoint_group.web.name
  zone                   = "us-central1-a"
  instance               = google_compute_instance.web2.name
  ip_address             = google_compute_instance.web2.network_interface[0].network_ip
  port                   = 80
}

resource "google_compute_health_check" "web" {
  name = "hc-drill-gcp1"

  http_health_check {
    port         = 80
    request_path = "/"
  }
}

resource "google_compute_backend_service" "web" {
  name                  = "bs-drill-gcp1"
  protocol              = "HTTP"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  health_checks         = [google_compute_health_check.web.id]

  backend {
    group                 = google_compute_network_endpoint_group.web.id
    balancing_mode        = "RATE"
    max_rate_per_endpoint = 100
  }
}

resource "google_compute_url_map" "web" {
  name            = "lb-drill-gcp1"
  default_service = google_compute_backend_service.web.id
}

resource "google_compute_target_http_proxy" "web" {
  name    = "proxy-drill-gcp1"
  url_map = google_compute_url_map.web.id
}

resource "google_compute_global_address" "web" {
  name = "ip-drill-gcp1"
}

resource "google_compute_global_forwarding_rule" "web" {
  name                  = "http-drill-gcp1"
  target                = google_compute_target_http_proxy.web.id
  ip_address            = google_compute_global_address.web.address
  port_range            = "80"
  load_balancing_scheme = "EXTERNAL_MANAGED"
}

output "site_ip" {
  value = google_compute_global_address.web.address
}
