terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.region
}

variable "region" {
  type    = string
  default = "us-east-1"
}

variable "instance_type" {
  description = "t3.small (2 GB) alcanza para api + postgres; el build de la imagen necesita >1 GB."
  type        = string
  default     = "t3.small"
}

variable "key_name" {
  description = "Nombre de un key pair EC2 existente para SSH (usado por infra/deploy.sh)."
  type        = string
}

variable "ssh_cidr" {
  description = "CIDR autorizado para SSH, p. ej. 203.0.113.10/32. No uses 0.0.0.0/0."
  type        = string
}

variable "volume_size_gb" {
  type    = number
  default = 30
}

data "aws_ssm_parameter" "al2023" {
  # AMI x86_64. Si cambias a una instancia Graviton (t4g), usa .../al2023-ami-kernel-default-arm64
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"
}

data "aws_vpc" "default" {
  default = true
}

resource "aws_security_group" "api" {
  name_prefix = "pichanga-api-"
  description = "Pichanga API: HTTPS publico, SSH restringido"
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description = "HTTP (ACME + redirect a HTTPS)"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description = "HTTPS"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description = "SSH"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.ssh_cidr]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  lifecycle {
    create_before_destroy = true
  }
}

# IP fija: el dominio del API (<ip>.sslip.io) no cambia al reiniciar la instancia.
resource "aws_eip" "api" {
  domain = "vpc"
}

locals {
  # sslip.io resuelve 1-2-3-4.sslip.io -> 1.2.3.4, lo que permite un certificado
  # Let's Encrypt sin comprar dominio. Reemplazar por tu dominio propio cuando lo tengas.
  api_domain = "${replace(aws_eip.api.public_ip, ".", "-")}.sslip.io"
}

resource "aws_instance" "api" {
  ami                    = data.aws_ssm_parameter.al2023.value
  instance_type          = var.instance_type
  key_name               = var.key_name
  vpc_security_group_ids = [aws_security_group.api.id]

  metadata_options {
    http_tokens = "required" # IMDSv2
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = var.volume_size_gb
    encrypted   = true
  }

  user_data = templatefile("${path.module}/user-data.sh.tftpl", {
    api_domain = local.api_domain
  })
  user_data_replace_on_change = false

  tags = {
    Name = "pichanga-api"
  }
}

resource "aws_eip_association" "api" {
  instance_id   = aws_instance.api.id
  allocation_id = aws_eip.api.id
}

output "public_ip" {
  value = aws_eip.api.public_ip
}

output "api_url" {
  description = "Usar como NEXT_PUBLIC_API_URL en Amplify"
  value       = "https://${local.api_domain}"
}

output "deploy_command" {
  value = "ADMIN_EMAIL=<tu-correo> CORS_ORIGINS=https://<tu-app>.amplifyapp.com ./infra/deploy.sh ec2-user@${aws_eip.api.public_ip}"
}
