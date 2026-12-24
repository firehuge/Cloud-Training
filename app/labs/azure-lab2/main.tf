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
  name     = "rg-lab2"
  location = "eastus"
}

# Storage account names are shared by all Azure customers, so this one includes part of your subscription ID.
resource "azurerm_storage_account" "main" {
  name                = "stlab2${substr(data.azurerm_client_config.current.subscription_id, 0, 8)}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  account_tier             = "Standard"
  account_replication_type = "LRS" # three copies in one datacenter

  # Nobody can read anything without signing in, whatever a container says.
  allow_nested_items_to_be_public = false

  # Real Azure then keeps the old copy whenever a file is overwritten. The simulator only stores this
  # setting, so the lab protects a file with a snapshot instead.
  blob_properties {
    versioning_enabled = true
  }
}

resource "azurerm_storage_container" "docs" {
  name                  = "docs"
  storage_account_id    = azurerm_storage_account.main.id
  container_access_type = "private"
}

# Old files move to cheaper storage on their own.
resource "azurerm_storage_management_policy" "main" {
  storage_account_id = azurerm_storage_account.main.id

  rule {
    name    = "cool-after-30-days"
    enabled = true

    filters {
      blob_types = ["blockBlob"]
    }

    actions {
      base_blob {
        tier_to_cool_after_days_since_modification_greater_than = 30
      }
    }
  }
}

output "account" {
  value = azurerm_storage_account.main.name
}
