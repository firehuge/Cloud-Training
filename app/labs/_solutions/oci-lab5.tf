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

# A compartment is a folder for resources. Policies say which group may do what, and where.
resource "oci_identity_compartment" "dev" {
  compartment_id = local.simulator_tenancy
  name           = "dev"
  description    = "Development"
}

resource "oci_identity_group" "devs" {
  compartment_id = local.simulator_tenancy
  name           = "developers"
  description    = "Developers"
}

# Too much on purpose: this lets the developers manage everything in the whole tenancy.
resource "oci_identity_policy" "devs" {
  compartment_id = local.simulator_tenancy
  name           = "developers-policy"
  description    = "What developers may do"
  statements     = ["Allow group developers to manage all-resources in compartment dev"]
}

# Your turn, in step 3: change the statement so that developers may manage all-resources only in compartment dev.

output "compartment" {
  value = oci_identity_compartment.dev.name
}
