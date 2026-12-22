---
title: "trade-recon, part 5: the AWS infrastructure, and what validate does not prove"
slug: trade-recon-5-aws-infrastructure
date: 2026-12-24
summary: "It walks through the decisions in the code that I would defend in a review, and what is still missing before an apply would produce a working service."
series: trade-recon
part: 5
repo: https://github.com/narditech/trade-recon
---
# The AWS infrastructure, and what `validate` does not prove

The last part of this series is about `infra/terraform` in [trade-recon](https://github.com/narditech/trade-recon). It describes an AWS deployment for the API and the Kafka consumer: ECS Fargate, MSK Serverless, RDS PostgreSQL and ECR. CI formats and validates it on every push to `main` and every pull request.

`terraform validate` checks that the configuration is syntactically correct and internally consistent. It does not check that the resulting system can pull an image, reach its database or serve a request. So this article does two things: it walks through the decisions in the code that I would defend in a review, and it lists, plainly, what is still missing before an `apply` would produce a working service.

## One image, two services

The API and the consumer are the same Python package started with different commands. Terraform models that directly:

```hcl
locals {
  services = {
    api      = { command = ["uvicorn", "recon.api:app", "--host", "0.0.0.0", "--port", "8000"] }
    consumer = { command = ["python", "-m", "recon.consumer"] }
  }
}

resource "aws_ecs_task_definition" "svc" {
  for_each                 = local.services
  family                   = "trade-recon-${each.key}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  ...
  container_definitions = jsonencode([{
    name    = each.key
    image   = "${aws_ecr_repository.app.repository_url}:${var.image_tag}"
    command = each.value.command
    ...
  }])
}
```

`for_each` over a map keeps the two task definitions and services identical except for the command, so a change to logging or roles applies to both. Each service enables the deployment circuit breaker with rollback:

```hcl
deployment_circuit_breaker {
  enable   = true
  rollback = true
}
```

If a new task definition keeps failing to start, ECS stops the deployment and returns to the last working one instead of leaving the service flapping.

## Immutable, scanned images

```hcl
resource "aws_ecr_repository" "app" {
  name                 = "trade-recon"
  image_tag_mutability = "IMMUTABLE"
  image_scanning_configuration { scan_on_push = true }
}
```

With immutable tags, `trade-recon:<sha>` always means the same bytes, so a task definition is reproducible and a rollback really goes back to the old code. `image_tag` is a required variable documented as the git SHA, and CI builds the image with `github.sha` as its tag.

The image itself (`Dockerfile`) is based on `python:3.12-slim`, installs only the package, runs as a dedicated non-root user (UID 10001) and declares a health check against `/health`.

## Kafka with IAM and least privilege

The cluster is MSK Serverless with IAM authentication, so there are no Kafka usernames or passwords to manage:

```hcl
client_authentication {
  sasl {
    iam { enabled = true }
  }
}
```

The task role gets a policy scoped to exactly what the consumer does:

```hcl
statement {
  actions   = ["kafka-cluster:ReadData", "kafka-cluster:DescribeTopic"]
  resources = ["${replace(aws_msk_serverless_cluster.trades.arn, ":cluster/", ":topic/")}/trades.*"]
}
statement {
  actions   = ["kafka-cluster:WriteData"]
  resources = ["${replace(aws_msk_serverless_cluster.trades.arn, ":cluster/", ":topic/")}/trades.dlq"]
}
statement {
  actions   = ["kafka-cluster:AlterGroup", "kafka-cluster:DescribeGroup"]
  resources = ["${replace(aws_msk_serverless_cluster.trades.arn, ":cluster/", ":group/")}/trade-recon"]
}
```

The `replace()` turns the cluster ARN into topic and group ARNs. The consumer can read the trade topics, write only to the dead-letter topic and use only its own consumer group. It cannot write to `trades.internal` or create topics. One refinement: both services share the task role, so the API also receives Kafka permissions it does not use; separate roles per service would tighten that.

## A database without a password in state

```hcl
resource "aws_db_instance" "recon" {
  engine                      = "postgres"
  engine_version              = "16"
  manage_master_user_password = true # password lives in Secrets Manager, never in state
  storage_encrypted           = true
  backup_retention_period     = 7
  deletion_protection         = var.environment == "prod"
  skip_final_snapshot         = var.environment != "prod"
  ...
}
```

`manage_master_user_password` lets RDS generate and rotate the master password in Secrets Manager, so it never appears in the Terraform state file. Deletion protection and the final snapshot are tied to the environment, and the `environment` variable only accepts `dev`, `staging` or `prod`. The database security group only accepts port 5432 from the application security group.

Logs go to a CloudWatch log group with 30-day retention, the ECS cluster has Container Insights enabled, and every resource is tagged through the provider's `default_tags`.

## What is missing before `apply`

This is the part a reviewer would find, so here it is up front.

**Network egress.** The VPC has two private subnets and nothing else: no internet gateway, NAT gateway, route tables or VPC endpoints. Fargate tasks in those subnets could not pull the image from ECR or send logs to CloudWatch. The fix is either a NAT gateway or interface endpoints for ECR, CloudWatch Logs and Secrets Manager plus a gateway endpoint for S3.

**Reaching the API.** There is no load balancer, and the application security group has no ingress rule. The API would run, but nothing could call it. An Application Load Balancer in public subnets, a target group on port 8000 and an ingress rule from the load balancer are needed. The same security group is also attached to the MSK cluster without a rule that allows traffic between its members, which would need to be added.

**Application wiring.** The task definition passes `KAFKA_BOOTSTRAP` and `DB_HOST`, but the Python code does not use a database yet (the Postgres adapter from part 2 is still to be written), and no `secrets` block injects the database credentials. The consumer also creates a plain `AIOKafkaConsumer`; MSK IAM authentication needs SASL over TLS with an IAM token provider, which is not configured.

**State and delivery.** There is no remote backend, so state would live on the machine that runs `apply`. CI builds the image but does not push it to ECR, and nothing runs `plan` or `apply`. A real pipeline would push the SHA-tagged image, run `plan` on pull requests and `apply` on merge with an approval step.

## Why publish it like this

Because the decisions above (immutable artifacts, least-privilege IAM, no secrets in state, safe rollbacks, environment-aware protection) are the ones that are expensive to retrofit, and they are already in place. The missing pieces are well understood and mostly additive. Saying so is more useful to a reader, and more honest, than a diagram that implies a running system.

## Series recap

1. The business problem: seven outcomes, one per trade, exact decimals.
2. Architecture: a pure domain with thin FastAPI and Kafka adapters.
3. Matching: two passes, a greedy choice and its documented cost.
4. Testing: tests as the specification, an enforced coverage floor and a tamper-evident audit log.
5. Infrastructure: what the Terraform gets right and what it still needs.

Thanks for reading. The code is MIT-licensed at [github.com/narditech/trade-recon](https://github.com/narditech/trade-recon).
