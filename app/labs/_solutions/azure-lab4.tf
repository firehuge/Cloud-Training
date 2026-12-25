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
  name     = "rg-lab4"
  location = "eastus"
}

resource "azurerm_key_vault" "main" {
  name                       = "kv-lab4-${substr(data.azurerm_client_config.current.subscription_id, 0, 8)}"
  resource_group_name        = azurerm_resource_group.main.name
  location                   = azurerm_resource_group.main.location
  tenant_id                  = data.azurerm_client_config.current.tenant_id
  sku_name                   = "standard"
  rbac_authorization_enabled = true # access is decided by Azure roles
  soft_delete_retention_days = 7    # a deleted secret can be brought back for a week
}

# Creating a vault does not let you read what is inside. You need a data role for that, even as Owner.
resource "azurerm_role_assignment" "me" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = data.azurerm_client_config.current.object_id
}

resource "azurerm_key_vault_secret" "db" {
  name         = "db-password"
  value        = "Training-Only-1"
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.me]

  # Terraform creates the secret once. After that, whoever rotates it is in charge of the value.
  lifecycle {
    ignore_changes = [value, tags] # the Azure CLI adds a tag to secrets it sets
  }
}

resource "azurerm_key_vault_secret" "api" {
  name         = "api-key"
  value        = "Training-Only-2"
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.me]

  # Terraform creates the secret once. After that, whoever rotates it is in charge of the value.
  lifecycle {
    ignore_changes = [value, tags] # the Azure CLI adds a tag to secrets it sets
  }
}

# Your turn: add a second secret called "api-key".

output "vault" {
  value = azurerm_key_vault.main.name
}
