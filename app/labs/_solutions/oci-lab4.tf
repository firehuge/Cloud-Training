terraform {
  required_providers {
    oci = {
      source  = "oracle/oci"
      version = "~> 10.0"
    }
  }
}

# On real Oracle Cloud you also sign in with your own tenancy, user and API key.
provider "oci" {
  region = "us-ashburn-1"
}

# local.simulator_tenancy is your own simulated tenancy. It is also the root compartment.

# A vault holds encryption keys. Secrets are encrypted with one of those keys.
resource "oci_kms_vault" "main" {
  compartment_id = local.simulator_tenancy
  display_name   = "vault-lab4"
  vault_type     = "DEFAULT"
}

resource "oci_kms_key" "main" {
  compartment_id      = local.simulator_tenancy
  display_name        = "key-lab4"
  management_endpoint = oci_kms_vault.main.management_endpoint

  key_shape {
    algorithm = "AES"
    length    = 32
  }
}

# The secret's value is base64. "VHJhaW5pbmctT25seS0x" is Training-Only-1.
resource "oci_vault_secret" "db" {
  compartment_id = local.simulator_tenancy
  vault_id       = oci_kms_vault.main.id
  key_id         = oci_kms_key.main.id
  secret_name    = "db-password"

  secret_content {
    content_type = "BASE64"
    content      = base64encode("Training-Only-1")
  }
}

resource "oci_vault_secret" "api" {
  compartment_id = local.simulator_tenancy
  vault_id       = oci_kms_vault.main.id
  key_id         = oci_kms_key.main.id
  secret_name    = "api-key"

  secret_content {
    content_type = "BASE64"
    content      = base64encode("Training-Only-2")
  }
}

# Your turn: add a second secret called "api-key" in the same vault.

output "vault_id" {
  value = oci_kms_vault.main.id
}
