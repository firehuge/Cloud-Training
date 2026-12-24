terraform {
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 5.0"
    }
  }
}

# On real Azure you also set subscription_id here, or in the ARM_SUBSCRIPTION_ID variable.
provider "azurerm" {
  features {}
}

# Free build. Anything you write here runs in your own simulated Azure subscription.
# Try: add a subnet, press Plan, read it, then press Apply and watch the canvas.

resource "azurerm_resource_group" "main" {
  name     = "rg-sandbox"
  location = "eastus"
}

resource "azurerm_virtual_network" "sandbox" {
  name                = "vnet-sandbox"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  address_space       = ["10.50.0.0/16"]
}
