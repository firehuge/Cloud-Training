terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.0"
    }
  }
}

provider "aws" {
  region = "us-east-1"
}

data "aws_caller_identity" "current" {}

locals {
  prefix = "lab6"
  tags = {
    Project     = "lab6"
    Environment = "training"
  }
}

# ---------- network ----------
resource "aws_vpc" "main" {
  cidr_block = "10.60.0.0/16"
  tags       = merge(local.tags, { Name = "${local.prefix}-vpc" })
}

resource "aws_subnet" "private" {
  count             = 2
  vpc_id            = aws_vpc.main.id
  cidr_block        = cidrsubnet(aws_vpc.main.cidr_block, 8, count.index + 1)
  availability_zone = ["us-east-1a", "us-east-1b"][count.index]
  tags              = merge(local.tags, { Name = "${local.prefix}-private-${count.index + 1}" })
}

# ---------- storage ----------
resource "aws_s3_bucket" "uploads" {
  bucket        = "cpt-lab6-${data.aws_caller_identity.current.account_id}"
  force_destroy = true
  tags          = local.tags
}

# ---------- identity ----------
resource "aws_iam_role" "fn" {
  name = "${local.prefix}-fn-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "fn" {
  name = "read-uploads"
  role = aws_iam_role.fn.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "s3:GetObject"
      Resource = "${aws_s3_bucket.uploads.arn}/*"
    }]
  })
}

# ---------- compute ----------
data "archive_file" "fn" {
  type        = "zip"
  source_file = "${path.module}/handler.py"
  output_path = "${path.module}/handler.zip"
}

resource "aws_lambda_function" "fn" {
  function_name    = "${local.prefix}-resize"
  role             = aws_iam_role.fn.arn
  runtime          = "python3.13"
  handler          = "handler.main"
  filename         = data.archive_file.fn.output_path
  source_code_hash = data.archive_file.fn.output_base64sha256
  tags             = local.tags

  environment {
    variables = {
      BUCKET = aws_s3_bucket.uploads.bucket
    }
  }
}
