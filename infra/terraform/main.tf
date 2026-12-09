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

variable "api_domain" {
  description = "Nombre completo de la API, p. ej. api.midominio.com. Vacío = se usa <ip>.sslip.io (sin dominio propio)."
  type        = string
  default     = ""

  validation {
    condition     = var.api_domain == "" || can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}$", var.api_domain))
    error_message = "api_domain debe ser un nombre de dominio en minúsculas, p. ej. api.midominio.com (sin https:// ni barras)."
  }
}

variable "route53_zone_name" {
  description = "Zona alojada de Route 53 donde crear el registro A de api_domain, p. ej. midominio.com. Vacío = no se toca DNS (créalo tú donde esté tu dominio)."
  type        = string
  default     = ""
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
  # sslip.io resuelve 1-2-3-4.sslip.io -> 1.2.3.4, lo que permite un certificado Let's Encrypt sin comprar dominio.
  # Si se indica api_domain se usa ese en su lugar.
  sslip_domain = "${replace(aws_eip.api.public_ip, ".", "-")}.sslip.io"
  api_domain   = var.api_domain != "" ? var.api_domain : local.sslip_domain
}

# DNS en Route 53 (opcional). La zona debe existir: se crea sola al registrar el dominio en Route 53,
# o la creas tú si el dominio está en otro registrador y delegas sus servidores de nombres a Route 53.
data "aws_route53_zone" "this" {
  count        = var.route53_zone_name != "" ? 1 : 0
  name         = var.route53_zone_name
  private_zone = false
}

resource "aws_route53_record" "api" {
  count   = var.route53_zone_name != "" ? 1 : 0
  zone_id = data.aws_route53_zone.this[0].zone_id
  name    = var.api_domain
  type    = "A"
  ttl     = 300
  records = [aws_eip.api.public_ip]

  lifecycle {
    precondition {
      condition     = var.api_domain != ""
      error_message = "Si indicas route53_zone_name también debes indicar api_domain."
    }
    precondition {
      condition     = var.api_domain == var.route53_zone_name || endswith(var.api_domain, ".${var.route53_zone_name}")
      error_message = "api_domain debe pertenecer a la zona route53_zone_name."
    }
  }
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

  lifecycle {
    # El script de arranque solo corre la primera vez. Si cambia (p. ej. al poner api_domain después), Terraform
    # intentaría actualizar la instancia (puede implicar detenerla) sin efecto real. El dominio de Caddy de una
    # instancia ya creada se cambia a mano: ver docs/despliegue-aws.md.
    ignore_changes = [user_data]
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
  value = "ADMIN_EMAIL=<tu-correo> CORS_ORIGINS=https://<tu-front> ./infra/deploy.sh ec2-user@${aws_eip.api.public_ip}"
}

output "dns_record_needed" {
  description = "Si no usas Route 53 con Terraform, crea este registro DNS donde esté tu dominio"
  value       = var.api_domain != "" && var.route53_zone_name == "" ? "Registro A: ${var.api_domain} -> ${aws_eip.api.public_ip}" : "No hace falta: ${var.route53_zone_name != "" ? "Terraform crea el registro en Route 53" : "se usa sslip.io"}"
}
