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

resource "google_compute_network" "main" {
  name                    = "vpc-lab3"
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "web" {
  name          = "lab3-web"
  network       = google_compute_network.main.id
  region        = "us-central1"
  ip_cidr_range = "10.30.1.0/24"
}

# Firewall rules belong to the VPC. This one applies to every VM that has the network tag "web".
# 35.235.240.0/20 is Identity-Aware Proxy: you sign in with Google first, so SSH is never open to the internet.
resource "google_compute_firewall" "ssh" {
  name          = "allow-iap-ssh"
  network       = google_compute_network.main.name
  source_ranges = ["35.235.240.0/20"]
  target_tags   = ["web"]

  allow {
    protocol = "tcp"
    ports    = ["22"]
  }
}

resource "google_compute_firewall" "http" {
  name          = "allow-http"
  network       = google_compute_network.main.name
  source_ranges = ["0.0.0.0/0"]
  target_tags   = ["web"]

  allow {
    protocol = "tcp"
    ports    = ["80"]
  }
}

# An address that stays yours when the VM stops.
resource "google_compute_address" "web" {
  name   = "ip-web"
  region = "us-central1"
}

resource "google_compute_instance" "web" {
  name         = "vm-web"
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
    echo "<h1>Hello from $(hostname)</h1>" > /var/www/html/index.html
  EOT
}

output "public_ip" {
  value = google_compute_address.web.address
}
