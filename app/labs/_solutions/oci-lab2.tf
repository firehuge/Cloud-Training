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

# Object Storage keeps files in buckets. A bucket is private unless you open it.
resource "oci_objectstorage_bucket" "docs" {
  compartment_id = local.simulator_tenancy
  namespace      = data.oci_objectstorage_namespace.ns.namespace
  name           = "lab2-docs"
  access_type    = "NoPublicAccess"

  # Overwriting or deleting a file keeps the old copy.
  versioning = "Enabled"
}

data "oci_objectstorage_namespace" "ns" {
  compartment_id = local.simulator_tenancy
}

output "bucket" {
  value = oci_objectstorage_bucket.docs.name
}

output "namespace" {
  value = data.oci_objectstorage_namespace.ns.namespace
}
