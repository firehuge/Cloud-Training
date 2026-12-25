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

# The VPC is your private network. In Google Cloud it is global: one VPC covers every region.
# "Custom mode" means that you choose the subnets yourself. Auto mode would make one in every region.
resource "google_compute_network" "main" {
  name                    = "vpc-lab1"
  auto_create_subnetworks = false
}

# A subnet belongs to one region and covers all zones in it. The address ranges must not overlap.
resource "google_compute_subnetwork" "web" {
  name          = "web"
  network       = google_compute_network.main.id
  region        = "us-central1"
  ip_cidr_range = "10.20.1.0/24"
}

resource "google_compute_subnetwork" "data" {
  name          = "data"
  network       = google_compute_network.main.id
  region        = "us-central1"
  ip_cidr_range = "10.20.3.0/24"
}

# This one is in Europe, but it is in the same VPC. No peering or VPN is needed between the two.
resource "google_compute_subnetwork" "app" {
  name          = "app"
  network       = google_compute_network.main.id
  region        = "europe-west1"
  ip_cidr_range = "10.20.2.0/24"
}

# Your turn: add a third subnet called "data" in us-central1 with the range 10.20.3.0/24.

output "vpc_id" {
  value = google_compute_network.main.id
}
