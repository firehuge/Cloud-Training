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

resource "oci_core_vcn" "main" {
  compartment_id = local.simulator_tenancy
  cidr_blocks    = ["10.30.0.0/16"]
  display_name   = "vcn-lab3"
}

resource "oci_core_internet_gateway" "main" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  display_name   = "igw-lab3"
  enabled        = true
}

# The default route table sends internet traffic to the internet gateway.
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
  cidr_block     = "10.30.1.0/24"
  display_name   = "web"
}

# The default security list lets in SSH (port 22) and ping, and nothing else.
resource "oci_core_default_security_list" "main" {
  manage_default_resource_id = oci_core_vcn.main.default_security_list_id

  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"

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

data "oci_identity_availability_domains" "ads" {
  compartment_id = local.simulator_tenancy
}

data "oci_core_images" "ol" {
  compartment_id           = local.simulator_tenancy
  operating_system         = "Oracle Linux"
  operating_system_version = "9"
}

resource "oci_core_instance" "web" {
  compartment_id      = local.simulator_tenancy
  availability_domain = data.oci_identity_availability_domains.ads.availability_domains[0].name
  display_name        = "vm-web"
  shape               = "VM.Standard.E2.1.Micro"

  create_vnic_details {
    subnet_id        = oci_core_subnet.web.id
    assign_public_ip = true
  }

  source_details {
    source_type = "image"
    source_id   = data.oci_core_images.ol.images[0].id
  }

  metadata = {
    user_data = base64encode(<<-EOT
      #!/bin/bash
      yum install -y nginx
      echo "<h1>Hello from vm-web</h1>" > /usr/share/nginx/html/index.html
    EOT
    )
  }
}

output "public_ip" {
  value = oci_core_instance.web.public_ip
}
