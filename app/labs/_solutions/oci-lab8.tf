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

# A VCN with a public subnet and a private subnet. The private subnet has its own route table.
resource "oci_core_vcn" "main" {
  compartment_id = local.simulator_tenancy
  cidr_blocks    = ["10.80.0.0/16"]
  display_name   = "vcn-lab8"
}

resource "oci_core_internet_gateway" "main" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  display_name   = "igw-lab8"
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

resource "oci_core_nat_gateway" "main" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  display_name   = "nat-lab8"
}

# Mistake: the private route table has no route, so private servers cannot start connections to the internet.
resource "oci_core_route_table" "private" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  display_name   = "rt-private"

  route_rules {
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
    network_entity_id = oci_core_nat_gateway.main.id
  }
}

resource "oci_core_subnet" "public" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  cidr_block     = "10.80.1.0/24"
  display_name   = "public"
}

resource "oci_core_subnet" "private" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  cidr_block     = "10.80.2.0/24"
  display_name   = "private"
  prohibit_public_ip_on_vnic = true
  route_table_id             = oci_core_route_table.private.id
}

resource "oci_core_subnet" "data" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  cidr_block     = "10.80.3.0/24"
  display_name   = "data"
  prohibit_public_ip_on_vnic = true
  route_table_id             = oci_core_route_table.private.id
}

# Your turn:
# 1. Add a route rule to rt-private: destination 0.0.0.0/0, destination_type CIDR_BLOCK, network_entity_id the NAT gateway.
# 2. Add a third subnet called data with 10.80.3.0/24, private, using rt-private.

data "oci_identity_availability_domains" "ads" {
  compartment_id = local.simulator_tenancy
}

data "oci_core_images" "ol" {
  compartment_id           = local.simulator_tenancy
  operating_system         = "Oracle Linux"
  operating_system_version = "9"
}

resource "oci_core_instance" "public" {
  compartment_id      = local.simulator_tenancy
  availability_domain = data.oci_identity_availability_domains.ads.availability_domains[0].name
  display_name        = "vm-public"
  shape               = "VM.Standard.E2.1.Micro"
  create_vnic_details {
    subnet_id        = oci_core_subnet.public.id
    assign_public_ip = true
  }
  source_details {
    source_type = "image"
    source_id   = data.oci_core_images.ol.images[0].id
  }
  metadata = {
    user_data = base64encode("#!/bin/bash\nyum install -y nginx\necho \"<h1>Served by vm-web</h1>\" > /usr/share/nginx/html/index.html\n")
  }
}

resource "oci_core_instance" "private" {
  compartment_id      = local.simulator_tenancy
  availability_domain = data.oci_identity_availability_domains.ads.availability_domains[0].name
  display_name        = "vm-private"
  shape               = "VM.Standard.E2.1.Micro"
  create_vnic_details {
    subnet_id        = oci_core_subnet.private.id
    assign_public_ip = false
  }
  source_details {
    source_type = "image"
    source_id   = data.oci_core_images.ol.images[0].id
  }
  metadata = {
    user_data = base64encode("#!/bin/bash\nyum install -y nginx\necho \"<h1>Served by vm-web</h1>\" > /usr/share/nginx/html/index.html\n")
  }
}

output "public_ip" {
  value = oci_core_instance.public.public_ip
}
