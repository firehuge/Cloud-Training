# Used once, at image build time, and only when Google Cloud is turned on (./install.sh --clouds aws,gcp).
# It adds the Google provider to the same local mirror as the providers in ../versions.tf.
terraform {
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "8.12.0"
    }
  }
}
