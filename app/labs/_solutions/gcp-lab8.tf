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

# One global VPC with a subnet in Iowa and a subnet in Belgium. Subnets in one VPC must never overlap.
resource "google_compute_network" "main" {
  name                    = "vpc-lab8"
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "iowa" {
  name          = "lab8-iowa"
  network       = google_compute_network.main.id
  region        = "us-central1"
  ip_cidr_range = "10.80.1.0/24"
}

resource "google_compute_subnetwork" "data" {
  name          = "lab8-data"
  network       = google_compute_network.main.id
  region        = "us-central1"
  ip_cidr_range = "10.80.3.0/24"
}

resource "google_compute_subnetwork" "belgium" {
  name          = "lab8-belgium"
  network       = google_compute_network.main.id
  region        = "europe-west1"
  ip_cidr_range = "10.81.1.0/24"
}

# Lets servers in the VPC reach each other on port 22, from 10.80.0.0/15, which covers Iowa, Belgium and the data subnet.
resource "google_compute_firewall" "internal" {
  name          = "allow-internal-ssh"
  network       = google_compute_network.main.name
  source_ranges = ["10.80.0.0/15"]
  allow {
    protocol = "tcp"
    ports    = ["22"]
  }
}

resource "google_compute_instance" "iowa" {
  name         = "vm-iowa"
  machine_type = "e2-small"
  zone         = "us-central1-a"
  tags         = ["app"]
  boot_disk {
    initialize_params {
      image = "debian-cloud/debian-12"
    }
  }
  network_interface {
    subnetwork = google_compute_subnetwork.iowa.id
  }
  metadata_startup_script = <<-EOT
    #!/bin/bash
    apt-get update && apt-get install -y nginx
    echo "<h1>Served by $(hostname)</h1>" > /var/www/html/index.html
  EOT
}

resource "google_compute_instance" "belgium" {
  name         = "vm-belgium"
  machine_type = "e2-small"
  zone         = "europe-west1-b"
  tags         = ["app"]
  boot_disk {
    initialize_params {
      image = "debian-cloud/debian-12"
    }
  }
  network_interface {
    subnetwork = google_compute_subnetwork.belgium.id
  }
  metadata_startup_script = <<-EOT
    #!/bin/bash
    apt-get update && apt-get install -y nginx
    echo "<h1>Served by $(hostname)</h1>" > /var/www/html/index.html
  EOT
}

# Your turn:
# 1. Check that the Iowa range 10.80.1.0/24 and the Belgium range 10.81.1.0/24 do not overlap.
# 2. Add a third subnet called lab8-data in us-central1 with 10.80.3.0/24.

output "iowa_private_ip" {
  value = google_compute_instance.iowa.network_interface[0].network_ip
}
