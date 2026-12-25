terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region = "us-east-1"
}

# Two teams built their VPCs separately. Now the shop needs the data team's API.
# The peering connection is in place, and nothing works.

variable "data_cidr" {
  description = "Address range of the data team's VPC"
  type        = string
  default     = "10.111.0.0/16"
}

locals {
  # The second /24 inside the data range, whatever its size.
  data_subnet = cidrsubnet(var.data_cidr, 24 - tonumber(split("/", var.data_cidr)[1]), 1)
}

# ---------- shop ----------
resource "aws_vpc" "shop" {
  cidr_block = "10.110.0.0/16"

  tags = {
    Name = "lab11-shop"
  }
}

resource "aws_subnet" "shop" {
  vpc_id            = aws_vpc.shop.id
  cidr_block        = "10.110.1.0/24"
  availability_zone = "us-east-1a"

  tags = {
    Name = "lab11-shop-a"
  }
}

resource "aws_security_group" "shop" {
  name        = "lab11-shop-sg"
  description = "Shop web server"
  vpc_id      = aws_vpc.shop.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# ---------- data ----------
resource "aws_vpc" "data" {
  cidr_block = var.data_cidr

  tags = {
    Name = "lab11-data"
  }
}

resource "aws_subnet" "data" {
  vpc_id            = aws_vpc.data.id
  cidr_block        = local.data_subnet
  availability_zone = "us-east-1a"

  tags = {
    Name = "lab11-data-a"
  }
}

resource "aws_security_group" "data" {
  name        = "lab11-data-sg"
  description = "Data API, from the shop VPC only"
  vpc_id      = aws_vpc.data.id

  ingress {
    from_port   = 8080
    to_port     = 8080
    protocol    = "tcp"
    cidr_blocks = [aws_vpc.shop.cidr_block]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# ---------- peering ----------
resource "aws_vpc_peering_connection" "main" {
  vpc_id      = aws_vpc.shop.id
  peer_vpc_id = aws_vpc.data.id
  auto_accept = true

  tags = {
    Name = "lab11-shop-to-data"
  }
}

resource "aws_route_table" "shop" {
  vpc_id = aws_vpc.shop.id

  tags = {
    Name = "lab11-shop-rt"
  }
}

resource "aws_route" "shop_to_data" {
  route_table_id            = aws_route_table.shop.id
  destination_cidr_block    = var.data_cidr
  vpc_peering_connection_id = aws_vpc_peering_connection.main.id
}

resource "aws_route_table_association" "shop" {
  subnet_id      = aws_subnet.shop.id
  route_table_id = aws_route_table.shop.id
}

resource "aws_route_table" "data" {
  vpc_id = aws_vpc.data.id

  tags = {
    Name = "lab11-data-rt"
  }
}

resource "aws_route" "data_to_shop" {
  route_table_id            = aws_route_table.data.id
  destination_cidr_block    = aws_vpc.shop.cidr_block
  vpc_peering_connection_id = aws_vpc_peering_connection.main.id
}

resource "aws_route_table_association" "data" {
  subnet_id      = aws_subnet.data.id
  route_table_id = aws_route_table.data.id
}

# ---------- servers ----------
data "aws_ami" "al2023" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["al20*-ami-20*-x86_64"]
  }
}

resource "aws_instance" "web" {
  ami                    = data.aws_ami.al2023.id
  instance_type          = "t3.micro"
  subnet_id              = aws_subnet.shop.id
  vpc_security_group_ids = [aws_security_group.shop.id]

  tags = {
    Name = "lab11-web"
  }
}

resource "aws_instance" "api" {
  ami                    = data.aws_ami.al2023.id
  instance_type          = "t3.micro"
  subnet_id              = aws_subnet.data.id
  vpc_security_group_ids = [aws_security_group.data.id]

  user_data = <<-EOF
    #!/bin/bash
    echo "<h1>Data API</h1><p>Hello from the other VPC.</p>" > /srv/index.html
    python3 -m http.server 8080 --directory /srv
  EOF

  tags = {
    Name = "lab11-api"
  }
}

output "api_url" {
  value = "http://${aws_instance.api.private_ip}:8080/"
}
