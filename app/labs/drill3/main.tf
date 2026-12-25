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

# INC-AWS-3: the site publisher role gets AccessDenied when it reads the
# static site files. A Deny left over from an audit is still in its policy.

data "aws_caller_identity" "current" {}

resource "aws_s3_bucket" "site" {
  bucket        = "drill-aws3-site-${data.aws_caller_identity.current.account_id}"
  force_destroy = true

  tags = {
    Name = "drill-aws3-site"
  }
}

resource "aws_s3_object" "index" {
  bucket       = aws_s3_bucket.site.id
  key          = "site/index.html"
  content      = "<h1>Static site</h1>"
  content_type = "text/html"
}

resource "aws_iam_role" "publisher" {
  name = "drill-aws3-publisher"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "publisher" {
  name = "drill-aws3-site-access"
  role = aws_iam_role.publisher.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ReadTheSite"
        Effect   = "Allow"
        Action   = "s3:*"
        Resource = "*"
      },
      {
        Sid      = "AuditFreeze"
        Effect   = "Deny"
        Action   = "s3:GetObject"
        Resource = "${aws_s3_bucket.site.arn}/site/*"
      },
    ]
  })
}

output "bucket" {
  value = aws_s3_bucket.site.bucket
}

output "role" {
  value = aws_iam_role.publisher.name
}
