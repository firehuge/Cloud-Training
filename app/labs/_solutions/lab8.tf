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

# A private report server reads files from S3. It must never touch the internet.
# Two things are wrong: the network has no path to S3, and IAM refuses the read.

data "aws_caller_identity" "me" {}

# ---------- network: private only, no internet gateway and no NAT gateway ----------
resource "aws_vpc" "main" {
  cidr_block           = "10.80.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = {
    Name = "lab8-vpc"
  }
}

resource "aws_subnet" "private" {
  vpc_id            = aws_vpc.main.id
  cidr_block        = "10.80.11.0/24"
  availability_zone = "us-east-1a"

  tags = {
    Name = "lab8-private"
  }
}

resource "aws_route_table" "private" {
  vpc_id = aws_vpc.main.id

  tags = {
    Name = "lab8-private-rt"
  }
}

resource "aws_route_table_association" "private" {
  subnet_id      = aws_subnet.private.id
  route_table_id = aws_route_table.private.id
}

resource "aws_security_group" "app" {
  name        = "lab8-app-sg"
  description = "Report server: HTTPS out, nothing in"
  vpc_id      = aws_vpc.main.id

  egress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_vpc_endpoint" "s3" {
  vpc_id            = aws_vpc.main.id
  service_name      = "com.amazonaws.us-east-1.s3"
  vpc_endpoint_type = "Gateway"
  route_table_ids   = [aws_route_table.private.id]
}

# ---------- storage ----------
resource "aws_s3_bucket" "reports" {
  bucket = "cpt-lab8-${data.aws_caller_identity.me.account_id}"
}

resource "aws_s3_object" "q4" {
  bucket  = aws_s3_bucket.reports.id
  key     = "reports/q4.csv"
  content = "region,revenue\neast,120\nwest,95\n"
}

# ---------- identity ----------
resource "aws_iam_role" "app" {
  name = "lab8-app-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "app" {
  name = "lab8-report-access"
  role = aws_iam_role.app.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "AllowReports"
        Effect   = "Allow"
        Action   = "s3:GetObject"
        Resource = "${aws_s3_bucket.reports.arn}/reports/*"
      },
    ]
  })
}

resource "aws_iam_instance_profile" "app" {
  name = "lab8-app-profile"
  role = aws_iam_role.app.name
}

# ---------- compute ----------
data "aws_ami" "al2023" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["al20*-ami-20*-x86_64"]
  }
}

resource "aws_instance" "app" {
  ami                    = data.aws_ami.al2023.id
  instance_type          = "t3.micro"
  subnet_id              = aws_subnet.private.id
  vpc_security_group_ids = [aws_security_group.app.id]
  iam_instance_profile   = aws_iam_instance_profile.app.name

  tags = {
    Name = "lab8-app"
  }
}

output "bucket" {
  value = aws_s3_bucket.reports.bucket
}

output "report_url" {
  value = "https://${aws_s3_bucket.reports.bucket}.s3.amazonaws.com/${aws_s3_object.q4.key}"
}
