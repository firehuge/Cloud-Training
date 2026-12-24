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

# Free build. Anything you write here runs in your own simulated Google Cloud project.
# Try: add a subnet, press Plan, read it, then press Apply and watch the canvas.

resource "google_compute_network" "sandbox" {
  name                    = "vpc-sandbox"
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "web" {
  name          = "sandbox-web"
  network       = google_compute_network.sandbox.id
  region        = "us-central1"
  ip_cidr_range = "10.50.1.0/24"
}
