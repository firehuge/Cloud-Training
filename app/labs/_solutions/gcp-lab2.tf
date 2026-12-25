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

data "google_client_config" "current" {}

# Bucket names are shared by everyone on Google Cloud, so this one starts with your project ID.
resource "google_storage_bucket" "docs" {
  name          = "${data.google_client_config.current.project}-lab2"
  location      = "US-CENTRAL1"
  storage_class = "STANDARD"

  # Permissions are set on the bucket with IAM, not file by file.
  uniform_bucket_level_access = true

  # Nobody can make this bucket public, not even by mistake.
  public_access_prevention = "enforced"

  # Overwriting or deleting a file keeps the old copy.
  versioning {
    enabled = true
  }

  # Your turn: add a lifecycle_rule here.

  lifecycle_rule {
    condition {
      num_newer_versions = 3
    }
    action {
      type = "Delete"
    }
  }
}

output "bucket" {
  value = google_storage_bucket.docs.name
}
