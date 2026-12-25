terraform {
  required_providers {
    oci = {
      source  = "oracle/oci"
      version = "~> 10.0"
    }
  }
}

# On real Oracle Cloud you also sign in with your own tenancy, user and API key.
provider "oci" {
  region = "us-ashburn-1"
}

# local.simulator_tenancy is your own simulated tenancy. It is also the root compartment.

# This site is broken in three ways. The lab text helps you find them one at a time.
resource "oci_core_vcn" "main" {
  compartment_id = local.simulator_tenancy
  cidr_blocks    = ["10.60.0.0/16"]
  display_name   = "vcn-lab6"
}

resource "oci_core_internet_gateway" "main" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  display_name   = "igw-lab6"
  enabled        = true
}

resource "oci_core_default_route_table" "main" {
  manage_default_resource_id = oci_core_vcn.main.default_route_table_id
  route_rules {
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
    network_entity_id = oci_core_internet_gateway.main.id
  }
}

resource "oci_core_subnet" "web" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  cidr_block     = "10.60.1.0/24"
  display_name   = "web"
}

# Mistake 1: the security list lets in SSH, but not the web port, and not the health checks.
# Mistake 3: SSH is open to the whole internet in the default security list.

data "oci_identity_availability_domains" "ads" {
  compartment_id = local.simulator_tenancy
}

data "oci_core_images" "ol" {
  compartment_id           = local.simulator_tenancy
  operating_system         = "Oracle Linux"
  operating_system_version = "9"
}

resource "oci_core_instance" "web1" {
  compartment_id      = local.simulator_tenancy
  availability_domain = data.oci_identity_availability_domains.ads.availability_domains[0].name
  display_name        = "vm-web1"
  shape               = "VM.Standard.E2.1.Micro"
  create_vnic_details {
    subnet_id        = oci_core_subnet.web.id
    assign_public_ip = false
  }
  source_details {
    source_type = "image"
    source_id   = data.oci_core_images.ol.images[0].id
  }
  metadata = {
    user_data = base64encode("#!/bin/bash\nyum install -y nginx\necho \"<h1>Shop</h1>\" > /usr/share/nginx/html/index.html\n")
  }
}

resource "oci_core_instance" "web2" {
  compartment_id      = local.simulator_tenancy
  availability_domain = data.oci_identity_availability_domains.ads.availability_domains[0].name
  display_name        = "vm-web2"
  shape               = "VM.Standard.E2.1.Micro"
  create_vnic_details {
    subnet_id        = oci_core_subnet.web.id
    assign_public_ip = false
  }
  source_details {
    source_type = "image"
    source_id   = data.oci_core_images.ol.images[0].id
  }
  metadata = {
    user_data = base64encode("#!/bin/bash\nyum install -y nginx\necho \"<h1>Shop</h1>\" > /usr/share/nginx/html/index.html\n")
  }
}

resource "oci_load_balancer_load_balancer" "web" {
  compartment_id = local.simulator_tenancy
  display_name   = "lb-lab6"
  shape          = "flexible"
  subnet_ids     = [oci_core_subnet.web.id]
  shape_details {
    minimum_bandwidth_in_mbps = 10
    maximum_bandwidth_in_mbps = 100
  }
}

resource "oci_load_balancer_backend_set" "web" {
  load_balancer_id = oci_load_balancer_load_balancer.web.id
  name             = "web"
  policy           = "ROUND_ROBIN"
  health_checker {
    protocol = "HTTP"
    port     = 80
    url_path = "/"
  }
}

# Mistake 2: the second server is missing from the backend set. Add it.
resource "oci_load_balancer_backend" "web1" {
  load_balancer_id = oci_load_balancer_load_balancer.web.id
  backendset_name  = oci_load_balancer_backend_set.web.name
  ip_address       = oci_core_instance.web1.private_ip
  port             = 80
}

resource "oci_load_balancer_backend" "web2" {
  load_balancer_id = oci_load_balancer_load_balancer.web.id
  backendset_name  = oci_load_balancer_backend_set.web.name
  ip_address       = oci_core_instance.web2.private_ip
  port             = 80
}

resource "oci_load_balancer_listener" "web" {
  load_balancer_id         = oci_load_balancer_load_balancer.web.id
  name                     = "http"
  default_backend_set_name = oci_load_balancer_backend_set.web.name
  port                     = 80
  protocol                 = "HTTP"
}

output "site_ip" {
  value = oci_load_balancer_load_balancer.web.ip_address_details[0].ip_address
}

resource "oci_core_default_security_list" "main" {
  manage_default_resource_id = oci_core_vcn.main.default_security_list_id

  ingress_security_rules {
    protocol = "6"
    source   = "10.60.0.0/16"

    tcp_options {
      min = 22
      max = 22
    }
  }

  ingress_security_rules {
    protocol = "1"
    source   = "0.0.0.0/0"
  }

  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"

    tcp_options {
      min = 80
      max = 80
    }
  }

  egress_security_rules {
    protocol    = "all"
    destination = "0.0.0.0/0"
  }
}
