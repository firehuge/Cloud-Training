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

# A hub VNet for shared services and a spoke VNet for one team.
# Two mistakes are planted: the spoke uses the same range as the hub, and only one side of the peering exists.
locals {
  start_1 = <<-EOT
    #!/bin/bash
    apt-get update && apt-get install -y nginx
    echo "<h1>Served by $${hostname}</h1>" > /var/www/html/index.html
  EOT
  start_2 = <<-EOT
    #!/bin/bash
    apt-get update && apt-get install -y nginx
    echo "<h1>Served by $${hostname}</h1>" > /var/www/html/index.html
  EOT
}

resource "azurerm_resource_group" "main" {
  name     = "rg-drill-az2"
  location = "eastus"
}

resource "azurerm_virtual_network" "hub" {
  name                = "vnet-hub"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  address_space       = ["10.80.0.0/16"]
}

resource "azurerm_virtual_network" "spoke" {
  name                = "vnet-spoke"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  address_space       = ["10.81.0.0/16"]
}

resource "azurerm_subnet" "hub" {
  name                 = "shared"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.hub.name
  address_prefixes     = ["10.80.1.0/24"]
}

resource "azurerm_subnet" "spoke" {
  name                 = "app"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.spoke.name
  address_prefixes     = ["10.81.1.0/24"]
}

resource "azurerm_network_security_group" "hub" {
  name                = "nsg-hub"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  security_rule {
    name                       = "allow-ssh-from-spokes"
    priority                   = 200
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "22"
    source_address_prefix      = "VirtualNetwork"
    destination_address_prefix = "*"
  }
}

resource "azurerm_subnet_network_security_group_association" "hub" {
  subnet_id                 = azurerm_subnet.hub.id
  network_security_group_id = azurerm_network_security_group.hub.id
}

resource "azurerm_network_interface" "hub" {
  name                = "nic-hub"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  ip_configuration {
    name                          = "primary"
    subnet_id                     = azurerm_subnet.hub.id
    private_ip_address_allocation = "Dynamic"
  }
}

resource "azurerm_network_interface" "spoke" {
  name                = "nic-spoke"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  ip_configuration {
    name                          = "primary"
    subnet_id                     = azurerm_subnet.spoke.id
    private_ip_address_allocation = "Dynamic"
  }
}

resource "azurerm_linux_virtual_machine" "hub" {
  name                  = "vm-hub"
  resource_group_name   = azurerm_resource_group.main.name
  location              = azurerm_resource_group.main.location
  size                  = "Standard_B1s"
  admin_username        = "azureuser"
  network_interface_ids = [azurerm_network_interface.hub.id]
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

resource "azurerm_linux_virtual_machine" "spoke" {
  name                  = "vm-spoke"
  resource_group_name   = azurerm_resource_group.main.name
  location              = azurerm_resource_group.main.location
  size                  = "Standard_B1s"
  admin_username        = "azureuser"
  network_interface_ids = [azurerm_network_interface.spoke.id]
  custom_data           = base64encode(local.start_2)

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

# Peering is two connections, one in each direction. This is the hub side only.
resource "azurerm_virtual_network_peering" "hub_to_spoke" {
  name                      = "hub-to-spoke"
  resource_group_name       = azurerm_resource_group.main.name
  virtual_network_name      = azurerm_virtual_network.hub.name
  remote_virtual_network_id = azurerm_virtual_network.spoke.id
}

resource "azurerm_virtual_network_peering" "spoke_to_hub" {
  name                      = "spoke-to-hub"
  resource_group_name       = azurerm_resource_group.main.name
  virtual_network_name      = azurerm_virtual_network.spoke.name
  remote_virtual_network_id = azurerm_virtual_network.hub.id
}

# Your turn: fix the spoke range (use 10.81.0.0/16 and move its subnet to 10.81.1.0/24), then add the peering from the spoke back to the hub.

output "hub_private_ip" {
  value = azurerm_network_interface.hub.private_ip_address
}
