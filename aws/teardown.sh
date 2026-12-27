#!/usr/bin/env bash
set -euo pipefail

# Tear down the Serverless URL Shortener CloudFormation stack and empty S3.
# Usage:
#   STACK_NAME=url-shortener AWS_REGION=us-east-1 bash aws/teardown.sh

STACK_NAME="${STACK_NAME:-url-shortener}"
AWS_REGION="${AWS_REGION:-us-east-1}"

BUCKET="$(aws cloudformation describe-stacks \
  --region "$AWS_REGION" \
  --stack-name "$STACK_NAME" \
  --query "Stacks[0].Outputs[?OutputKey=='DashboardBucketName'].OutputValue" \
  --output text 2>/dev/null || true)"

if [[ -n "$BUCKET" && "$BUCKET" != "None" ]]; then
  echo "==> Emptying S3 bucket s3://${BUCKET}..."
  aws s3 rm "s3://${BUCKET}" --recursive --region "$AWS_REGION" || true
fi

echo "==> Deleting CloudFormation stack '${STACK_NAME}'..."
aws cloudformation delete-stack --region "$AWS_REGION" --stack-name "$STACK_NAME"
aws cloudformation wait stack-delete-complete --region "$AWS_REGION" --stack-name "$STACK_NAME"

echo "==> Checking for leftover CloudWatch log groups..."
aws logs describe-log-groups \
  --region "$AWS_REGION" \
  --log-group-name-prefix "/aws/lambda/${STACK_NAME}-" \
  --query "logGroups[].logGroupName" \
  --output text

echo "Teardown complete."
