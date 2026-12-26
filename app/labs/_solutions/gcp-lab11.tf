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

# A small environment that you will change and check with Terraform.
resource "google_compute_network" "main" {
  name                    = "vpc-lab11"
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "app" {
  name          = "lab11-app"
  network       = google_compute_network.main.id
  region        = "us-central1"
  ip_cidr_range = "10.110.1.0/24"
}

resource "google_compute_subnetwork" "data" {
  name          = "lab11-data"
  network       = google_compute_network.main.id
  region        = "us-central1"
  ip_cidr_range = "10.110.2.0/24"
}

resource "google_compute_instance" "app" {
  name         = "vm-app11"
  machine_type = "e2-medium"
  zone         = "us-central1-a"
  allow_stopping_for_update = true
  tags         = ["app"]
  boot_disk {
    initialize_params {
      image = "debian-cloud/debian-12"
    }
  }
  network_interface {
    subnetwork = google_compute_subnetwork.app.id
  }
  metadata_startup_script = <<-EOT
    #!/bin/bash
    apt-get update && apt-get install -y nginx
    echo "<h1>Served by $(hostname)</h1>" > /var/www/html/index.html
  EOT
}

data "google_client_config" "current" {}

resource "google_storage_bucket" "data" {
  name                        = "${data.google_client_config.current.project}-lab11"
  location                    = "US-CENTRAL1"
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  versioning {
    enabled = true
  }
}

# Your turn, one step at a time:
# 1. Add a subnet called lab11-data in us-central1 with 10.110.2.0/24.
# 2. Change the VM machine_type to e2-medium.
# 3. Turn on versioning for the bucket: versioning { enabled = true }
# 4. Delete the lab11-legacy subnet block, so Terraform removes that subnet.

output "bucket" {
  value = google_storage_bucket.data.name
}
