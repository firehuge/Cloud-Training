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

# Free build. Anything you write here runs against your own simulated AWS account.
# Try: add a VPC, press Plan, read it, then press Apply and watch the canvas.

resource "aws_vpc" "sandbox" {
  cidr_block           = "10.50.0.0/16"
  enable_dns_hostnames = true

  tags = {
    Name = "sandbox-vpc"
  }
}
