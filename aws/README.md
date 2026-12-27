# AWS CloudFormation Deployment Bundle

This folder contains the Infrastructure-as-Code bundle matching the **Serverless URL Shortener with Click Analytics** architecture diagram.

## Contents

- `template.yaml` — Pure AWS CloudFormation template provisioning CloudFront, S3 (OAC), DynamoDB single-table (`LINK#<code>` / `META` & `DAY#<date>` + `OwnerIndex` GSI), Cognito User Pool (self-registration disabled), Management/Redirect/Cleanup Lambdas with Function URLs and separate IAM roles, EventBridge Scheduler (daily cleanup), SNS click alert topic, CloudWatch log groups (14-day retention) & alarms, and AWS Budgets monthly cost alert.
- `deploy.sh` — Deploys the stack, zips and uploads the three Python 3.13 Lambda handlers, builds the React dashboard, syncs `dist/` to S3, and invalidates CloudFront.
- `teardown.sh` — Empties the S3 bucket, deletes the CloudFormation stack, and checks for remaining log groups.
- `lambdas/management.py` — Link CRUD API handler (`POST /api/links`, `GET /api/links`, `GET /api/links/{code}/stats`, `DELETE /api/links/{code}`).
- `lambdas/redirect.py` — Public redirect handler (`GET /r/{code}`) with expiry check, atomic DynamoDB counter increment, 302 redirect, and single threshold SNS alert.
- `lambdas/cleanup.py` — Daily EventBridge cleanup handler deleting expired links and their daily statistics.

## Quick start

```bash
OWNER_EMAIL=you@example.com bash aws/deploy.sh
```

Set `ENFORCE_COGNITO_AUTH=false` only if you want to test the deployed API without signing in through Cognito. Keep it `true` for production deployments.
