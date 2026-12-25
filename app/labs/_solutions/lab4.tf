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

data "aws_caller_identity" "current" {}

# The trust policy answers: who may use this role? Here, only EC2 instances.
resource "aws_iam_role" "app" {
  name = "lab4-app-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

# The permissions policy answers: what may the role do?
# Least privilege means naming the exact actions and the exact bucket, never "*".
resource "aws_iam_policy" "read_reports" {
  name        = "lab4-read-reports"
  description = "Read one bucket and nothing else"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ListTheBucket"
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = "arn:aws:s3:::cpt-reports-${data.aws_caller_identity.current.account_id}"
      },
      {
        Sid      = "ReadTheObjects"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject"]
        Resource = "arn:aws:s3:::cpt-reports-${data.aws_caller_identity.current.account_id}/*"
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "app" {
  role       = aws_iam_role.app.name
  policy_arn = aws_iam_policy.read_reports.arn
}

# EC2 cannot use a role directly. It needs this wrapper.
resource "aws_iam_instance_profile" "app" {
  name = "lab4-app-profile"
  role = aws_iam_role.app.name
}
