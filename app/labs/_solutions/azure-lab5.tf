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

data "azurerm_client_config" "current" {}

resource "azurerm_resource_group" "main" {
  name     = "rg-lab5"
  location = "eastus"
}

resource "azurerm_storage_account" "reports" {
  name                = "stlab5${substr(data.azurerm_client_config.current.subscription_id, 0, 8)}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  allow_nested_items_to_be_public = false
}

# A managed identity is an account for an app. Azure looks after its password, so there is nothing to leak.
resource "azurerm_user_assigned_identity" "app" {
  name                = "id-report-app"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
}

# Too much on purpose: the app only reads reports, but this lets it change everything in the group.
resource "azurerm_role_assignment" "app" {
  scope                = azurerm_storage_account.reports.id
  role_definition_name = "Storage Blob Data Reader"
  principal_id         = azurerm_user_assigned_identity.app.principal_id
}

output "group_id" {
  value = azurerm_resource_group.main.id
}

output "principal_id" {
  value = azurerm_user_assigned_identity.app.principal_id
}

output "storage_id" {
  value = azurerm_storage_account.reports.id
}
