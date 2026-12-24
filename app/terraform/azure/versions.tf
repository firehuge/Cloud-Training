# Used once, at image build time, and only when Azure is turned on (./install.sh --clouds aws,azure).
# It adds the Azure provider to the same local mirror as the providers in ../versions.tf.
terraform {
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "5.16.0"
    }
  }
}
