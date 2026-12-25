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

# A VCN is your private network in one region. Everything else in the network lives inside it.
resource "oci_core_vcn" "main" {
  compartment_id = local.simulator_tenancy
  cidr_blocks    = ["10.20.0.0/16"]
  display_name   = "vcn-lab1"
  dns_label      = "lab1"
}

# A subnet is a slice of the VCN range. Oracle keeps 3 addresses in every subnet.
resource "oci_core_subnet" "web" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  cidr_block     = "10.20.1.0/24"
  display_name   = "web"
  dns_label      = "web"
}

resource "oci_core_subnet" "app" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  cidr_block     = "10.20.2.0/24"
  display_name   = "app"
  dns_label      = "app"
}

resource "oci_core_subnet" "data" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  cidr_block     = "10.20.3.0/24"
  display_name   = "data"
  dns_label      = "data"
}

# Your turn: add a third subnet called "data" with the range 10.20.3.0/24.

output "vcn_id" {
  value = oci_core_vcn.main.id
}
