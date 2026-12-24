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

# A service account is a login for a program instead of a person.
resource "google_service_account" "app" {
  account_id   = "shop-app"
  display_name = "Web shop"
}

# The secret is only a name and settings. The value is in a version of it.
resource "google_secret_manager_secret" "db" {
  secret_id = "db-password"

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "db" {
  secret      = google_secret_manager_secret.db.id
  secret_data = "Training-Only-1"
}

# This app may read this one secret, and nothing else.
resource "google_secret_manager_secret_iam_member" "app" {
  secret_id = google_secret_manager_secret.db.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.app.email}"
}

# Your turn: add a secret called "api-key" with one version.

output "app_email" {
  value = google_service_account.app.email
}
