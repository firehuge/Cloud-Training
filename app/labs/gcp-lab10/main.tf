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

# The web server is up, but visitors time out. One firewall rule wins before the rule you expect.
resource "google_compute_network" "main" {
  name                    = "vpc-lab10"
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "web" {
  name          = "lab10-web"
  network       = google_compute_network.main.id
  region        = "us-central1"
  ip_cidr_range = "10.100.1.0/24"
}

# Mistake 1: this DENY has priority 900, so it is read before allow-http at 1000 and wins.
resource "google_compute_firewall" "deny" {
  name          = "deny-http-old"
  network       = google_compute_network.main.name
  priority      = 900
  source_ranges = ["0.0.0.0/0"]
  target_tags   = ["web"]
  deny {
    protocol = "tcp"
    ports    = ["80"]
  }
}

resource "google_compute_firewall" "http" {
  name          = "allow-http"
  network       = google_compute_network.main.name
  priority      = 1000
  source_ranges = ["0.0.0.0/0"]
  target_tags   = ["web"]
  allow {
    protocol = "tcp"
    ports    = ["80"]
  }
}

# Mistake 2: SSH is open to the whole internet. Use Identity-Aware Proxy, 35.235.240.0/20.
resource "google_compute_firewall" "ssh" {
  name          = "allow-ssh"
  network       = google_compute_network.main.name
  source_ranges = ["0.0.0.0/0"]
  target_tags   = ["web"]
  allow {
    protocol = "tcp"
    ports    = ["22"]
  }
}

resource "google_compute_address" "web" {
  name   = "ip-lab10"
  region = "us-central1"
}

resource "google_compute_instance" "web" {
  name         = "vm-web10"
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
    access_config {
      nat_ip = google_compute_address.web.address
    }
  }
  metadata_startup_script = <<-EOT
    #!/bin/bash
    apt-get update && apt-get install -y nginx
    echo "<h1>Served by $(hostname)</h1>" > /var/www/html/index.html
  EOT
}

output "public_ip" {
  value = google_compute_address.web.address
}
