# Two spoke VNets joined by a Virtual WAN hub
terraform {
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
  }
}

provider "azurerm" {
  features {}
  subscription_id = var.subscription_id
}

variable "subscription_id" {
  type = string
}

resource "azurerm_resource_group" "net" {
  name     = "rg-iac-network"
  location = "eastus"
}

resource "azurerm_virtual_network" "spoke_a" {
  name                = "vnet-iac-spoke-a"
  resource_group_name = azurerm_resource_group.net.name
  location            = azurerm_resource_group.net.location
  address_space       = ["10.61.0.0/16"]
}

resource "azurerm_subnet" "a_app" {
  name                 = "snet-app"
  resource_group_name  = azurerm_resource_group.net.name
  virtual_network_name = azurerm_virtual_network.spoke_a.name
  address_prefixes     = ["10.61.1.0/24"]
}

resource "azurerm_virtual_network" "spoke_b" {
  name                = "vnet-iac-spoke-b"
  resource_group_name = azurerm_resource_group.net.name
  location            = azurerm_resource_group.net.location
  address_space       = ["10.62.0.0/16"]
}

resource "azurerm_subnet" "b_app" {
  name                 = "snet-app"
  resource_group_name  = azurerm_resource_group.net.name
  virtual_network_name = azurerm_virtual_network.spoke_b.name
  address_prefixes     = ["10.62.1.0/24"]
}

resource "azurerm_virtual_wan" "main" {
  name                = "vwan-iac"
  resource_group_name = azurerm_resource_group.net.name
  location            = azurerm_resource_group.net.location
}

resource "azurerm_virtual_hub" "main" {
  name                = "vhub-iac"
  resource_group_name = azurerm_resource_group.net.name
  location            = azurerm_resource_group.net.location
  virtual_wan_id      = azurerm_virtual_wan.main.id
  address_prefix      = "10.60.0.0/23"
}

resource "azurerm_virtual_hub_connection" "a" {
  name                      = "conn-spoke-a"
  virtual_hub_id            = azurerm_virtual_hub.main.id
  remote_virtual_network_id = azurerm_virtual_network.spoke_a.id
}

resource "azurerm_virtual_hub_connection" "b" {
  name                      = "conn-spoke-b"
  virtual_hub_id            = azurerm_virtual_hub.main.id
  remote_virtual_network_id = azurerm_virtual_network.spoke_b.id
}
