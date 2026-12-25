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

# Reports live in storage, the database password lives in Key Vault, and an app reads both with a managed identity.
resource "azurerm_resource_group" "main" {
  name     = "rg-drill-az3"
  location = "eastus"
}

# Too open on purpose: this account lets containers be made public.
resource "azurerm_storage_account" "reports" {
  name                = "stdrill-az3${substr(data.azurerm_client_config.current.subscription_id, 0, 8)}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  allow_nested_items_to_be_public = false
}

resource "azurerm_storage_container" "reports" {
  name                  = "reports"
  storage_account_id    = azurerm_storage_account.reports.id
  container_access_type = "private" # anyone with the link can read the files
}

resource "azurerm_key_vault" "main" {
  name                       = "kv-drill-az3-${substr(data.azurerm_client_config.current.subscription_id, 0, 8)}"
  resource_group_name        = azurerm_resource_group.main.name
  location                   = azurerm_resource_group.main.location
  tenant_id                  = data.azurerm_client_config.current.tenant_id
  sku_name                   = "standard"
  rbac_authorization_enabled = true
  soft_delete_retention_days = 7
}

resource "azurerm_role_assignment" "me" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = data.azurerm_client_config.current.object_id
}

resource "azurerm_key_vault_secret" "db" {
  name         = "db-password"
  value        = "Training-Only-9"
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.me]
}

resource "azurerm_user_assigned_identity" "app" {
  name                = "id-drill-az3-app"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
}

# Too much on purpose: the app only reads reports and one secret, but Contributor lets it change everything in the group.
resource "azurerm_role_assignment" "app" {
  scope                = azurerm_storage_account.reports.id
  role_definition_name = "Storage Blob Data Reader"
  principal_id         = azurerm_user_assigned_identity.app.principal_id
}

resource "azurerm_role_assignment" "app_secret" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.app.principal_id
}

# Your turn:
# 1. Make the storage account private: allow_nested_items_to_be_public = false and container_access_type = "private".
# 2. Replace the Contributor assignment with "Storage Blob Data Reader" on the storage account.
# 3. Add a second assignment: "Key Vault Secrets User" on the vault, for the same identity.

output "storage" {
  value = azurerm_storage_account.reports.name
}

output "principal_id" {
  value = azurerm_user_assigned_identity.app.principal_id
}
