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

# A reporting app reads files from a bucket and a password from Secret Manager. Its login should reach only those two.
resource "google_service_account" "app" {
  account_id   = "reports-app"
  display_name = "Reports app"
}

resource "google_storage_bucket" "reports" {
  name                        = "${data.google_client_config.current.project}-drill-gcp3"
  location                    = "US-CENTRAL1"
  uniform_bucket_level_access = true
  # Too open on purpose: public access prevention is not enforced.
  public_access_prevention    = "enforced"
}

# Too open on purpose: anyone on the internet may read the bucket.
resource "google_secret_manager_secret" "db" {
  secret_id = "drill-gcp3-db-password"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "db" {
  secret      = google_secret_manager_secret.db.id
  secret_data = "Training-Only-9"
}

# Too much on purpose: Editor lets the app change nearly everything in the project.
resource "google_storage_bucket_iam_member" "app" {
  bucket = google_storage_bucket.reports.name
  role   = "roles/storage.objectViewer"
  member  = "serviceAccount:${google_service_account.app.email}"
}

# Your turn:
# 1. Remove the allUsers grant, and set public_access_prevention = "enforced" on the bucket.
# 2. Replace the project Editor grant with a google_storage_bucket_iam_member: roles/storage.objectViewer on the reports bucket.
# 3. Add a google_secret_manager_secret_iam_member: roles/secretmanager.secretAccessor on drill-gcp3-db-password, for the same service account.

output "app_email" {
  value = google_service_account.app.email
}

output "bucket" {
  value = google_storage_bucket.reports.name
}

resource "google_secret_manager_secret_iam_member" "app" {
  secret_id = google_secret_manager_secret.db.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.app.email}"
}
