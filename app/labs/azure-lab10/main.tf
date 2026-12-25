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

# The web server is up, but visitors time out, and the server itself cannot reach the internet to install updates.
# Two rules are wrong. Read them in priority order, lowest number first.
locals {
  start_1 = <<-EOT
    #!/bin/bash
    apt-get update && apt-get install -y nginx
    echo "<h1>Served by $${hostname}</h1>" > /var/www/html/index.html
  EOT
}

resource "azurerm_resource_group" "main" {
  name     = "rg-lab10"
  location = "eastus"
}

resource "azurerm_virtual_network" "main" {
  name                = "vnet-lab10"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  address_space       = ["10.100.0.0/16"]
}

resource "azurerm_subnet" "web" {
  name                 = "web"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.100.1.0/24"]
}

# Mistake 1: deny-web-legacy has priority 150, so it is read before allow-http at 200 and wins.
# Mistake 2: deny-outbound-internet stops the server from reaching anything outside the virtual network.
resource "azurerm_network_security_group" "web" {
  name                = "nsg-lab10"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  security_rule {
    name                       = "deny-web-legacy"
    priority                   = 150
    direction                  = "Inbound"
    access                     = "Deny"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "80"
    source_address_prefix      = "*"
    destination_address_prefix = "*"
  }

  security_rule {
    name                       = "allow-http"
    priority                   = 200
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "80"
    source_address_prefix      = "Internet"
    destination_address_prefix = "*"
  }

  security_rule {
    name                       = "allow-ssh-admin"
    priority                   = 300
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "22"
    source_address_prefix      = "203.0.113.10/32"
    destination_address_prefix = "*"
  }

  security_rule {
    name                       = "deny-outbound-internet"
    priority                   = 400
    direction                  = "Outbound"
    access                     = "Deny"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "*"
    source_address_prefix      = "*"
    destination_address_prefix = "Internet"
  }
}

resource "azurerm_subnet_network_security_group_association" "web" {
  subnet_id                 = azurerm_subnet.web.id
  network_security_group_id = azurerm_network_security_group.web.id
}

resource "azurerm_public_ip" "web" {
  name                = "pip-lab10"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  allocation_method   = "Static"
  sku                 = "Standard"
}

resource "azurerm_network_interface" "web" {
  name                = "nic-lab10"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  ip_configuration {
    name                          = "primary"
    subnet_id                     = azurerm_subnet.web.id
    private_ip_address_allocation = "Dynamic"
    public_ip_address_id          = azurerm_public_ip.web.id
  }
}

resource "azurerm_linux_virtual_machine" "web" {
  name                  = "vm-web10"
  resource_group_name   = azurerm_resource_group.main.name
  location              = azurerm_resource_group.main.location
  size                  = "Standard_B1s"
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

# Your turn: remove the deny-web-legacy rule, and remove the deny-outbound-internet rule.

output "public_ip" {
  value = azurerm_public_ip.web.ip_address
}
