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

# INC-GCP-2: pods on the GKE cluster cannot start, and the Cloud Router does not
# advertise the cluster ranges. The secondary range for pods overlaps the
# primary range of the subnet.

resource "google_compute_network" "main" {
  name                    = "vpc-drill-gcp2"
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "gke" {
  name          = "drill-gcp2-gke"
  network       = google_compute_network.main.id
  region        = "us-central1"
  ip_cidr_range = "10.230.0.0/20"

  # Fixed: the pods range is outside the primary range and the services range.
  secondary_ip_range {
    range_name    = "pods"
    ip_cidr_range = "10.232.0.0/16"
  }

  secondary_ip_range {
    range_name    = "services"
    ip_cidr_range = "10.231.0.0/22"
  }
}

# The Cloud Router advertises the subnet ranges to on-premises over Cloud VPN.
resource "google_compute_router" "main" {
  name    = "drill-gcp2-router"
  network = google_compute_network.main.id
  region  = "us-central1"

  bgp {
    asn               = 64514
    advertise_mode    = "CUSTOM"
    advertised_groups = ["ALL_SUBNETS"]
  }
}

output "subnet" {
  value = google_compute_subnetwork.gke.name
}
