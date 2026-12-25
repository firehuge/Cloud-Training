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

# Production is down, and this time nobody tells you how many mistakes there are. Work from the outside in.

resource "azurerm_resource_group" "main" {
  name     = "rg-lab12"
  location = "eastus"
}

resource "azurerm_virtual_network" "main" {
  name                = "vnet-lab12"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  address_space       = ["10.120.0.0/16"]
}

resource "azurerm_subnet" "web" {
  name                 = "web"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.120.1.0/24"]
}

resource "azurerm_network_security_group" "web" {
  name                = "nsg-lab12"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  security_rule {
    name                       = "deny-http-maintenance"
    priority                   = 100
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
    name                       = "allow-ssh"
    priority                   = 300
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "22"
    source_address_prefix      = "Internet"
    destination_address_prefix = "*"
  }
}

resource "azurerm_subnet_network_security_group_association" "web" {
  subnet_id                 = azurerm_subnet.web.id
  network_security_group_id = azurerm_network_security_group.web.id
}

resource "azurerm_public_ip" "lb" {
  name                = "pip-lab12"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  allocation_method   = "Static"
  sku                 = "Standard"
}

resource "azurerm_lb" "web" {
  name                = "lb-lab12"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  sku                 = "Standard"

  frontend_ip_configuration {
    name                 = "public"
    public_ip_address_id = azurerm_public_ip.lb.id
  }
}

resource "azurerm_lb_backend_address_pool" "web" {
  name            = "web-servers"
  loadbalancer_id = azurerm_lb.web.id
}

# The load balancer asks each server on this port whether it is alive.
resource "azurerm_lb_probe" "http" {
  name            = "http"
  loadbalancer_id = azurerm_lb.web.id
  protocol        = "Tcp"
  port            = 8080 # mistake: nginx listens on 80, so every probe fails
}

resource "azurerm_lb_rule" "http" {
  name                           = "http"
  loadbalancer_id                = azurerm_lb.web.id
  protocol                       = "Tcp"
  frontend_port                  = 80
  backend_port                   = 80
  frontend_ip_configuration_name = "public"
  backend_address_pool_ids       = [azurerm_lb_backend_address_pool.web.id]
  probe_id                       = azurerm_lb_probe.http.id
}

resource "azurerm_network_interface" "web1" {
  name                = "nic-web1"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  ip_configuration {
    name                          = "primary"
    subnet_id                     = azurerm_subnet.web.id
    private_ip_address_allocation = "Dynamic"
  }
}

resource "azurerm_network_interface" "web2" {
  name                = "nic-web2"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  ip_configuration {
    name                          = "primary"
    subnet_id                     = azurerm_subnet.web.id
    private_ip_address_allocation = "Dynamic"
  }
}

resource "azurerm_network_interface_backend_address_pool_association" "web1" {
  network_interface_id    = azurerm_network_interface.web1.id
  ip_configuration_name   = "primary"
  backend_address_pool_id = azurerm_lb_backend_address_pool.web.id
}

locals {
  start_web = <<-EOT
    #!/bin/bash
    apt-get update && apt-get install -y nginx
    echo "<h1>Served by $(hostname)</h1>" > /var/www/html/index.html
  EOT
}

resource "azurerm_linux_virtual_machine" "web1" {
  name                  = "vm-web1"
  resource_group_name   = azurerm_resource_group.main.name
  location              = azurerm_resource_group.main.location
  size                  = "Standard_B1s"
  admin_username        = "azureuser"
  network_interface_ids = [azurerm_network_interface.web1.id]
  custom_data           = base64encode(local.start_web)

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

resource "azurerm_linux_virtual_machine" "web2" {
  name                  = "vm-web2"
  resource_group_name   = azurerm_resource_group.main.name
  location              = azurerm_resource_group.main.location
  size                  = "Standard_B1s"
  admin_username        = "azureuser"
  network_interface_ids = [azurerm_network_interface.web2.id]
  custom_data           = base64encode(local.start_web)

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

# Metrics from the load balancer go here, so the next person can see what happened.
resource "azurerm_log_analytics_workspace" "main" {
  name                = "log-lab12"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  sku                 = "PerGB2018"
  retention_in_days   = 30
}

resource "azurerm_monitor_diagnostic_setting" "lb" {
  name                       = "to-log-analytics"
  target_resource_id         = azurerm_lb.web.id
  log_analytics_workspace_id = azurerm_log_analytics_workspace.main.id

  enabled_metric {
    category = "AllMetrics"
  }
}

output "site_ip" {
  value = azurerm_public_ip.lb.ip_address
}
