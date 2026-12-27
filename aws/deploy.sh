#!/usr/bin/env bash
set -euo pipefail

# Deploy the Serverless URL Shortener stack with AWS CloudFormation.
# Usage:
#   OWNER_EMAIL=you@example.com bash aws/deploy.sh
# Optional environment variables:
#   STACK_NAME=url-shortener
#   AWS_REGION=us-east-1
#   MONTHLY_BUDGET_USD=5
#   ENFORCE_COGNITO_AUTH=true

STACK_NAME="${STACK_NAME:-url-shortener}"
AWS_REGION="${AWS_REGION:-us-east-1}"
OWNER_EMAIL="${OWNER_EMAIL:-}"
MONTHLY_BUDGET_USD="${MONTHLY_BUDGET_USD:-5}"
ENFORCE_COGNITO_AUTH="${ENFORCE_COGNITO_AUTH:-true}"

if [[ -z "$OWNER_EMAIL" ]]; then
  echo "Error: OWNER_EMAIL is required (e.g. OWNER_EMAIL=you@example.com bash aws/deploy.sh)"
  exit 1
fi

echo "==> 1/5 Deploying CloudFormation stack '${STACK_NAME}' in ${AWS_REGION}..."
aws cloudformation deploy \
  --region "$AWS_REGION" \
  --stack-name "$STACK_NAME" \
  --template-file aws/template.yaml \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides \
    ProjectName="$STACK_NAME" \
    OwnerEmail="$OWNER_EMAIL" \
    MonthlyBudgetUsd="$MONTHLY_BUDGET_USD" \
    EnforceCognitoAuth="$ENFORCE_COGNITO_AUTH"

get_output() {
  aws cloudformation describe-stacks \
    --region "$AWS_REGION" \
    --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" \
    --output text
}

SITE_URL="$(get_output SiteUrl)"
DIST_ID="$(get_output CloudFrontDistributionId)"
BUCKET="$(get_output DashboardBucketName)"
POOL_ID="$(get_output CognitoUserPoolId)"
MGMT_FN="$(get_output ManagementFunctionName)"
REDIR_FN="$(get_output RedirectFunctionName)"
CLEAN_FN="$(get_output CleanupFunctionName)"

echo "==> 2/5 Packaging and uploading Lambda functions..."
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

for fn_pair in "management:${MGMT_FN}" "redirect:${REDIR_FN}" "cleanup:${CLEAN_FN}"; do
  src="${fn_pair%%:*}"
  name="${fn_pair##*:}"
  cp "aws/lambdas/${src}.py" "${TMP_DIR}/index.py"
  (cd "$TMP_DIR" && zip -q "${src}.zip" index.py)
  aws lambda update-function-code \
    --region "$AWS_REGION" \
    --function-name "$name" \
    --zip-file "fileb://${TMP_DIR}/${src}.zip" > /dev/null
  rm -f "${TMP_DIR}/index.py"
done

echo "==> 3/5 Building React frontend..."
npm run build

echo "==> 4/5 Uploading dashboard assets to private S3 bucket s3://${BUCKET}..."
aws s3 sync dist/ "s3://${BUCKET}/" --delete --region "$AWS_REGION"

echo "==> 5/5 Invalidating CloudFront cache..."
aws cloudfront create-invalidation \
  --distribution-id "$DIST_ID" \
  --paths "/*" > /dev/null

echo ""
echo "Deployment complete!"
echo "Site URL:              ${SITE_URL}"
echo "Cognito User Pool ID:  ${POOL_ID}"
echo ""
echo "Next steps:"
echo "  1. Confirm the SNS email subscription sent to ${OWNER_EMAIL}."
echo "  2. (If ENFORCE_COGNITO_AUTH=true) Create the owner user:"
echo "     aws cognito-idp admin-create-user --region ${AWS_REGION} --user-pool-id ${POOL_ID} --username ${OWNER_EMAIL}"
echo "     aws cognito-idp admin-set-user-password --region ${AWS_REGION} --user-pool-id ${POOL_ID} --username ${OWNER_EMAIL} --password '<STRONG_PASSWORD>' --permanent"
