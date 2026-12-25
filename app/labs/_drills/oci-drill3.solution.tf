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

# A finance team gets its own compartment, a vault with a secret, and a private bucket.
resource "oci_identity_compartment" "finance" {
  compartment_id = local.simulator_tenancy
  name           = "finance"
  description    = "Finance team"
}

resource "oci_identity_group" "finance" {
  compartment_id = local.simulator_tenancy
  name           = "finance-team"
  description    = "Finance team"
}

# Too much on purpose: the finance team may manage everything in the whole tenancy.
resource "oci_identity_policy" "finance" {
  compartment_id = local.simulator_tenancy
  name           = "finance-policy"
  description    = "What the finance team may do"
  statements     = ["Allow group finance-team to manage all-resources in compartment finance"]
}

resource "oci_kms_vault" "main" {
  compartment_id = oci_identity_compartment.finance.id
  display_name   = "vault-drill-oci3"
  vault_type     = "DEFAULT"
}

resource "oci_kms_key" "main" {
  compartment_id      = oci_identity_compartment.finance.id
  display_name        = "key-drill-oci3"
  management_endpoint = oci_kms_vault.main.management_endpoint
  key_shape {
    algorithm = "AES"
    length    = 32
  }
}

resource "oci_vault_secret" "db" {
  compartment_id = oci_identity_compartment.finance.id
  vault_id       = oci_kms_vault.main.id
  key_id         = oci_kms_key.main.id
  secret_name    = "finance-db-password"
  secret_content {
    content_type = "BASE64"
    content      = base64encode("Training-Only-9")
  }
}

data "oci_objectstorage_namespace" "ns" {
  compartment_id = local.simulator_tenancy
}

# Too open on purpose: anyone can read the objects in this bucket.
resource "oci_objectstorage_bucket" "reports" {
  compartment_id = oci_identity_compartment.finance.id
  namespace      = data.oci_objectstorage_namespace.ns.namespace
  name           = "drill-oci3-finance"
  access_type    = "NoPublicAccess"
}

# Your turn:
# 1. Set access_type = "NoPublicAccess" on the bucket.
# 2. Change the policy statement to: Allow group finance-team to manage all-resources in compartment finance

output "namespace" {
  value = data.oci_objectstorage_namespace.ns.namespace
}
