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

# A public web subnet and a private database subnet. Security lists guard subnets, and network security groups guard single VNICs.
resource "oci_core_vcn" "main" {
  compartment_id = local.simulator_tenancy
  cidr_blocks    = ["10.70.0.0/16"]
  display_name   = "vcn-lab7"
}

resource "oci_core_internet_gateway" "main" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  display_name   = "igw-lab7"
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
  cidr_block     = "10.70.1.0/24"
  display_name   = "web"
}

resource "oci_core_subnet" "db" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  cidr_block     = "10.70.3.0/24"
  display_name   = "db"
  prohibit_public_ip_on_vnic = true
  security_list_ids          = [oci_core_security_list.db.id]
}

# The database security list lets port 5432 in from the whole internet range. That is too open.
# Your turn: change the source to the web subnet, 10.70.1.0/24.
resource "oci_core_security_list" "db" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  display_name   = "sl-db"

  ingress_security_rules {
    protocol = "6"
    source   = "10.70.1.0/24"
    tcp_options {
      min = 5432
      max = 5432
    }
  }
}

# A network security group for the database VNIC.
resource "oci_core_network_security_group" "db" {
  compartment_id = local.simulator_tenancy
  vcn_id         = oci_core_vcn.main.id
  display_name   = "nsg-db"
}

# Your turn: add a rule to this group that allows TCP 5432 from the web subnet.
# A packet is allowed if a security list of the subnet OR a network security group of the VNIC allows it.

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
    user_data = base64encode("#!/bin/bash\nyum install -y nginx\necho \"<h1>Served by vm-web</h1>\" > /usr/share/nginx/html/index.html\n")
  }
}

resource "oci_core_instance" "db" {
  compartment_id      = local.simulator_tenancy
  availability_domain = data.oci_identity_availability_domains.ads.availability_domains[0].name
  display_name        = "vm-db"
  shape               = "VM.Standard.E2.1.Micro"
  create_vnic_details {
    subnet_id        = oci_core_subnet.db.id
    assign_public_ip = false
    nsg_ids          = [oci_core_network_security_group.db.id]
  }
  source_details {
    source_type = "image"
    source_id   = data.oci_core_images.ol.images[0].id
  }
  metadata = {
    user_data = base64encode("#!/bin/bash\n# The database listens on port 5432.\nyum install -y postgresql-server\npostgresql --port 5432 &\n")
  }
}

output "web_ip" {
  value = oci_core_instance.web.public_ip
}

output "db_private_ip" {
  value = oci_core_instance.db.private_ip
}

resource "oci_core_network_security_group_security_rule" "db" {
  network_security_group_id = oci_core_network_security_group.db.id
  direction                 = "INGRESS"
  protocol                  = "6"
  source                    = "10.70.1.0/24"
  source_type               = "CIDR_BLOCK"

  tcp_options {
    destination_port_range {
      min = 5432
      max = 5432
    }
  }
}
