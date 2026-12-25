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

# A small environment that you will change, shrink and check with Terraform, without surprises.
locals {
  start_1 = <<-EOT
    #!/bin/bash
    apt-get update && apt-get install -y nginx
    echo "<h1>Served by $${hostname}</h1>" > /var/www/html/index.html
  EOT
}

resource "azurerm_resource_group" "main" {
  name     = "rg-lab11"
  location = "eastus"

  tags = {
    environment = "prod"
    owner       = "platform"
  }
}

resource "azurerm_virtual_network" "main" {
  name                = "vnet-lab11"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  address_space       = ["10.110.0.0/16"]
}

resource "azurerm_subnet" "web" {
  name                 = "web"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.110.1.0/24"]
}

resource "azurerm_subnet" "app" {
  name                 = "app"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.110.2.0/24"]
}

resource "azurerm_network_security_group" "web" {
  name                = "nsg-lab11"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
}

resource "azurerm_network_interface" "web" {
  name                = "nic-lab11"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  ip_configuration {
    name                          = "primary"
    subnet_id                     = azurerm_subnet.web.id
    private_ip_address_allocation = "Dynamic"
  }
}

resource "azurerm_linux_virtual_machine" "web" {
  name                  = "vm-app11"
  resource_group_name   = azurerm_resource_group.main.name
  location              = azurerm_resource_group.main.location
  size                  = "Standard_B2s"
  admin_username        = "azureuser"
  network_interface_ids = [azurerm_network_interface.web.id]
  custom_data           = base64encode(local.start_1)

  # A public key for training. Nobody has the private half.
  admin_ssh_key {
    username   = "azureuser"
    public_key = "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQC+vZ/bwGPcs11XRNTqqdfEFyE/rjiE4ZynvM4k8mwZIXghZ9+xmyBeNNPvGC14mjiAzyUhhC9RlUxBbVGKwhRO0mBKogH/ZMQoYJLOG3Aoz7KnoRR+apUrdHSj/5qNaEiDwFsh/tYC6f8+4/KMgyk79rt5JZNog6+SbuTOg4r8r/InSZ+EVY533WuujIdQRcVGcVVoXlaAPuIr0nDJrp/KSrLd/QTNjnHvwL003Xao/J21Bqa1D2jgq5wIu78IIcOnXyW0zsPwBW8cUFV04jbVHxN4DUfd6XCIKgORYOvIIrZkNaiIK13BY+LqDHknv5qOXdPHVl06DuhODBlXUp6j training"
  }

  os_disk {
    caching              = "ReadWrite"
    storage_account_type = "StandardSSD_LRS"
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "ubuntu-24_04-lts"
    sku       = "server"
    version   = "latest"
  }
}

# Your turn, one step at a time:
# 1. Add tags = { environment = "prod", owner = "platform" } to the resource group.
# 2. Add a subnet called app with the range 10.110.2.0/24.
# 3. Change the VM size to Standard_B2s.
# 4. Delete the legacy subnet block, so Terraform removes that subnet.

output "vm_size" {
  value = azurerm_linux_virtual_machine.web.size
}
