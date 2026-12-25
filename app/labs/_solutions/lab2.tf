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

# Bucket names are shared by every AWS customer in the world, so add something unique.
# The account ID is a common choice.
resource "aws_s3_bucket" "files" {
  bucket        = "cpt-lab2-${data.aws_caller_identity.current.account_id}"
  force_destroy = true # lets terraform destroy empty the bucket first

  tags = {
    Name = "lab2-files"
  }
}

# Versioning keeps the old copy every time a file is overwritten or deleted.
resource "aws_s3_bucket_versioning" "files" {
  bucket = aws_s3_bucket.files.id

  versioning_configuration {
    status = "Enabled"
  }
}

output "bucket" {
  value = aws_s3_bucket.files.bucket
}
