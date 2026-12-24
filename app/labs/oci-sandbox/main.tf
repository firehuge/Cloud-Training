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

# Free build. Anything you write here runs in your own simulated Oracle Cloud tenancy.
# Try: add a subnet, press Plan, read it, then press Apply and watch the canvas.

resource "oci_core_vcn" "sandbox" {
  compartment_id = local.simulator_tenancy
  cidr_blocks    = ["10.50.0.0/16"]
  display_name   = "vcn-sandbox"
}

resource "oci_core_subnet" "web" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.sandbox.id
  cidr_block     = "10.50.1.0/24"
  display_name   = "sandbox-web"
}
