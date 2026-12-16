---
title: "market-events-go, part 5: Terraform for S3 and a Go Lambda, on LocalStack or AWS"
slug: market-events-go-5-terraform-localstack-lambda
date: 2026-12-20
summary: "This part walks through the Terraform in terraform/, the Lambda build, and the design choice that lets the same configuration target LocalStack or AWS."
series: market-events-go
part: 5
repo: https://github.com/narditech/market-events-go
---
# Terraform for S3 and a Go Lambda, on LocalStack or AWS

The last stage of the [market-events-go](https://github.com/narditech/market-events-go) pipeline is serverless: the consumer's outbox flusher writes newline-delimited JSON to S3 (part 3), and an S3 notification starts a Go Lambda that summarizes each object and rebuilds a daily file. This part walks through the Terraform in `terraform/`, the Lambda build, and the design choice that lets the same configuration target LocalStack or AWS.

## One provider, two targets

The provider block takes every endpoint and every "skip" flag from variables:

```hcl
provider "aws" {
  region                      = var.aws_region
  access_key                  = var.aws_access_key
  secret_key                  = var.aws_secret_key
  skip_credentials_validation = var.use_localstack
  skip_metadata_api_check     = var.use_localstack
  skip_requesting_account_id  = var.use_localstack
  s3_use_path_style           = var.use_localstack

  endpoints {
    s3     = var.s3_endpoint
    lambda = var.lambda_endpoint
    iam    = var.iam_endpoint
    sts    = var.sts_endpoint
  }
}
```

(`terraform/main.tf`)

By default the endpoints are `null`, `use_localstack` is `false` and the access keys are `null`, so the provider uses its normal AWS endpoints and credential chain. The example variable file flips everything to LocalStack:

```hcl
use_localstack  = true
aws_access_key  = "test"
aws_secret_key  = "test"
s3_endpoint     = "http://localhost:4566"
lambda_endpoint = "http://localhost:4566"
iam_endpoint    = "http://localhost:4566"
sts_endpoint    = "http://localhost:4566"
```

(`terraform/localstack.tfvars.example`)

The access key variables are marked `sensitive`, and the `test`/`test` values are LocalStack's fixed lab credentials, not secrets. Real AWS is the default and LocalStack is the explicit opt-in, not the other way round. The README also warns that bucket names are global and that `bucket_name` must be changed before any apply outside the lab.

Running the stack locally takes four commands after `docker compose up -d`:

```bash
make lambda-zip
cp terraform/localstack.tfvars.example terraform/localstack.tfvars
terraform -chdir=terraform init
terraform -chdir=terraform apply -var-file=localstack.tfvars
```

## The bucket

```hcl
resource "aws_s3_bucket" "archive" {
  bucket        = var.bucket_name
  force_destroy = var.force_destroy
}

resource "aws_s3_bucket_public_access_block" "archive" {
  bucket                  = aws_s3_bucket.archive.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
```

All four public access settings are on, so neither an ACL nor a bucket policy can make the archive public by accident. `force_destroy` defaults to `true` for the lab, so `terraform destroy` can remove a bucket that still has objects in it; that variable should be `false` anywhere the data matters.

## The Lambda and its build

Go Lambdas run on the OS-only `provided.al2023` runtime: the deployment package contains a single executable named `bootstrap`. The Makefile builds it:

```make
lambda-zip:
	rm -rf build
	mkdir -p build
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -o build/bootstrap ./cmd/summary-lambda
	zip -j build/summary-lambda.zip build/bootstrap
```

`CGO_ENABLED=0` produces a statically linked binary that does not depend on the C library in the runtime image, and `-trimpath` removes local file paths from it. The architecture matches the function definition:

```hcl
resource "aws_lambda_function" "summary" {
  function_name = "nardi-tech-daily-summary"
  filename      = var.lambda_zip_path
  handler       = "bootstrap"
  runtime       = "provided.al2023"
  architectures = ["x86_64"]
  role          = aws_iam_role.summary.arn
  timeout       = 30
  memory_size   = 128
}
```

The entry point (`cmd/summary-lambda/main.go`) builds an S3 client and starts the handler with `lambda.Start`. It reads `S3_ENDPOINT` and falls back to `AWS_ENDPOINT_URL`, so the same binary can talk to LocalStack, which provides that variable to the functions it runs, or to real S3 when neither is set.

## The trigger, and the loop it avoids

```hcl
resource "aws_lambda_permission" "s3" {
  statement_id  = "AllowS3Invoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.summary.function_name
  principal     = "s3.amazonaws.com"
  source_arn    = aws_s3_bucket.archive.arn
}

resource "aws_s3_bucket_notification" "archive" {
  bucket = aws_s3_bucket.archive.id

  lambda_function {
    lambda_function_arn = aws_lambda_function.summary.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "archives/"
    filter_suffix       = ".jsonl"
  }

  depends_on = [aws_lambda_permission.s3]
}
```

Three details matter here.

**No recursion.** The Lambda writes its output to the same bucket, under `summaries/parts/YYYY-MM-DD/` and `summaries/daily/YYYY-MM-DD.json`. Without the prefix and suffix filters, every summary it writes would trigger it again. The handler also checks the key itself (`isArchiveObject`), so a misconfigured trigger would still not loop.

**Scoped permission.** `source_arn` restricts the invoke permission to S3 events from this bucket.

**Ordering.** S3 validates that it is allowed to invoke the function when the notification is created. `depends_on` makes Terraform create the permission first, which avoids a failure on the first apply.

## IAM, and what I would tighten

The Lambda's role can `GetObject`, `PutObject` and `ListBucket` on the archive bucket and write CloudWatch logs:

```hcl
Action = [
  "s3:GetObject",
  "s3:PutObject",
  "s3:ListBucket",
]
Resource = [
  aws_s3_bucket.archive.arn,
  "${aws_s3_bucket.archive.arn}/*",
]
```

That works, but it is broader than the function needs. It reads `archives/` and `summaries/parts/`, writes only `summaries/`, and lists only `summaries/parts/`. A tighter policy would restrict `PutObject` to `summaries/*`, `GetObject` to the two prefixes, add an `s3:prefix` condition on `ListBucket`, and scope the logs permission to the function's own log group instead of `arn:aws:logs:*:*:*`.

## What else a real account would need

- **Remote state.** There is no backend block, so state is local. An S3 backend with locking would be the first change.
- **Bucket hygiene.** Versioning, lifecycle rules for old archives, and an explicit encryption configuration (S3 encrypts new objects with SSE-S3 by default, but a key policy decision belongs in code).
- **Credentials in the Lambda.** The S3 client uses static credentials whenever `AWS_ACCESS_KEY_ID` is set, without passing a session token. On LocalStack that is fine. On real Lambda the role credentials are temporary and include `AWS_SESSION_TOKEN`, so the function should use the SDK's default credential chain there. That is a small fix, and a good example of why "works on LocalStack" is not the same as "works on AWS".
- **The rest of the pipeline.** Terraform covers the bucket, the Lambda and the trigger. Kafka, PostgreSQL and the consumer run in Docker Compose and on the host; they are not provisioned here.
- **Delivery.** CI checks `terraform fmt` and `validate`. There is no `plan` or `apply` in the pipeline.

## Series recap

1. The problem: duplicates, average-cost positions and rounding to the storage scale.
2. Architecture: one transaction per event, three goroutines, an S3-triggered Lambda.
3. The transactional outbox and its costs, including at-least-once delivery into S3.
4. Testing with real PostgreSQL, Kafka and LocalStack.
5. Terraform for S3 and Lambda, and what a real account would still need.

The code is MIT-licensed at [github.com/narditech/market-events-go](https://github.com/narditech/market-events-go).
