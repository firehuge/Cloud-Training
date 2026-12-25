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

resource "google_storage_bucket" "reports" {
  name                        = "${data.google_client_config.current.project}-lab5"
  location                    = "US-CENTRAL1"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
}

# The login of an app that reads reports. There is no key file, so there is nothing to leak.
resource "google_service_account" "app" {
  account_id   = "report-app"
  display_name = "Report reader"
}

# Too much on purpose: the app only reads reports, but Editor lets it change nearly everything in the project.
resource "google_storage_bucket_iam_member" "app" {
  bucket = google_storage_bucket.reports.name
  role   = "roles/storage.objectViewer"
  member  = "serviceAccount:${google_service_account.app.email}"
}

output "app_email" {
  value = google_service_account.app.email
}

output "bucket" {
  value = google_storage_bucket.reports.name
}
