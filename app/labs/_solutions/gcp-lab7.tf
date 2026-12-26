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

# Three tiers, told apart by network tags: web servers, app servers and the database.
resource "google_compute_network" "main" {
  name                    = "vpc-lab7"
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "web" {
  name          = "lab7-web"
  network       = google_compute_network.main.id
  region        = "us-central1"
  ip_cidr_range = "10.70.1.0/24"
}

resource "google_compute_subnetwork" "db" {
  name          = "lab7-db"
  network       = google_compute_network.main.id
  region        = "us-central1"
  ip_cidr_range = "10.70.3.0/24"
}

resource "google_compute_firewall" "web" {
  name          = "allow-web-http"
  network       = google_compute_network.main.name
  source_ranges = ["0.0.0.0/0"]
  target_tags   = ["web"]
  allow {
    protocol = "tcp"
    ports    = ["80"]
  }
}

# Too open on purpose: the database accepts port 5432 from the whole internet.
# Your turn: remove source_ranges and use source_tags = ["web"] instead, so only web servers get in.
resource "google_compute_firewall" "db" {
  name          = "allow-db"
  network       = google_compute_network.main.name
  source_tags   = ["web"]
  target_tags   = ["db"]
  allow {
    protocol = "tcp"
    ports    = ["5432"]
  }
}

resource "google_compute_firewall" "deny" {
  name          = "deny-db-others"
  network       = google_compute_network.main.name
  priority      = 1100
  source_ranges = ["0.0.0.0/0"]
  target_tags   = ["db"]
  deny {
    protocol = "tcp"
    ports    = ["5432"]
  }
}

# Your turn: add this kind of rule yourself. A DENY at priority 1100 is read after the allow at 1000,
# so web servers still get in, and everyone else is refused explicitly.

resource "google_compute_address" "db" {
  name   = "ip-db7"
  region = "us-central1"
}

resource "google_compute_address" "web" {
  name   = "ip-web7"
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
    echo "<h1>Served by $(hostname)</h1>" > /var/www/html/index.html
  EOT
}

resource "google_compute_instance" "db" {
  name         = "vm-db"
  machine_type = "e2-small"
  zone         = "us-central1-a"
  tags         = ["db"]
  boot_disk {
    initialize_params {
      image = "debian-cloud/debian-12"
    }
  }
  network_interface {
    subnetwork = google_compute_subnetwork.db.id
    access_config {
      nat_ip = google_compute_address.db.address
    }
  }
  metadata_startup_script = <<-EOT
    #!/bin/bash
    # The database listens on port 5432.
    apt-get update && apt-get install -y postgresql
    postgresql --port 5432 &
  EOT
}

output "web_ip" {
  value = google_compute_address.web.address
}

output "db_ip" {
  value = google_compute_address.db.address
}

output "db_private_ip" {
  value = google_compute_instance.db.network_interface[0].network_ip
}
