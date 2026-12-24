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

# A log group holds the logs of one application and decides how long to keep them.
# Without retention_in_days, logs are kept (and billed) forever.
resource "aws_cloudwatch_log_group" "app" {
  name              = "/lab5/shop-api"
  retention_in_days = 14
}

# A log stream is one source inside the group, usually one server or container.
resource "aws_cloudwatch_log_stream" "web1" {
  name           = "web-1"
  log_group_name = aws_cloudwatch_log_group.app.name
}
