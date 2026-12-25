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

# A small environment that you will change and check with Terraform.
resource "oci_core_vcn" "main" {
  compartment_id = local.simulator_tenancy
  cidr_blocks    = ["10.110.0.0/16"]
  display_name   = "vcn-lab11"
}

resource "oci_core_subnet" "app" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  cidr_block     = "10.110.1.0/24"
  display_name   = "app"
}

resource "oci_core_subnet" "staging" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  cidr_block     = "10.110.2.0/24"
  display_name   = "staging"
}

data "oci_identity_availability_domains" "ads" {
  compartment_id = local.simulator_tenancy
}

data "oci_core_images" "ol" {
  compartment_id           = local.simulator_tenancy
  operating_system         = "Oracle Linux"
  operating_system_version = "9"
}

resource "oci_core_instance" "app" {
  compartment_id      = local.simulator_tenancy
  availability_domain = data.oci_identity_availability_domains.ads.availability_domains[0].name
  display_name        = "vm-app11"
  shape               = "VM.Standard.E2.1.Micro"
  create_vnic_details {
    subnet_id        = oci_core_subnet.app.id
    assign_public_ip = false
  }
  source_details {
    source_type = "image"
    source_id   = data.oci_core_images.ol.images[0].id
  }
  metadata = {
    user_data = base64encode("#!/bin/bash\nyum install -y nginx\necho \"<h1>Served by vm-web</h1>\" > /usr/share/nginx/html/index.html\n")
  }
}

data "oci_objectstorage_namespace" "ns" {
  compartment_id = local.simulator_tenancy
}

resource "oci_objectstorage_bucket" "data" {
  compartment_id = local.simulator_tenancy
  namespace      = data.oci_objectstorage_namespace.ns.namespace
  name           = "lab11-data"
  versioning     = "Enabled"
  access_type    = "NoPublicAccess"
}

# Your turn, one step at a time:
# 1. Add a subnet called staging with 10.110.2.0/24.
# 2. Turn on versioning for the bucket: versioning = "Enabled".
# 3. Delete the legacy subnet block, so Terraform removes that subnet.
