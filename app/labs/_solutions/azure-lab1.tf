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

# Everything in Azure lives in a resource group. Delete the group and everything in it goes too.
resource "azurerm_resource_group" "main" {
  name     = "rg-lab1"
  location = "eastus"
}

# The virtual network (VNet) is your private network.
resource "azurerm_virtual_network" "main" {
  name                = "vnet-lab1"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  address_space       = ["10.20.0.0/16"]
}

# Subnets split the VNet into parts that can have different rules. In Azure a subnet covers
# every availability zone in the region.
resource "azurerm_subnet" "web" {
  name                 = "web"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.20.1.0/24"]
}

resource "azurerm_subnet" "app" {
  name                 = "app"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.20.2.0/24"]
}

resource "azurerm_subnet" "data" {
  name                 = "data"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.20.3.0/24"]
}

# Your turn: add a third subnet called "data" with the range 10.20.3.0/24.

output "vnet_id" {
  value = azurerm_virtual_network.main.id
}
