import fs from 'node:fs';
import path from 'node:path';
import type {CloudFormationFile} from '../src/types.ts';

function resolveAwsDir(): string {
  const moduleRelative = path.resolve(import.meta.dirname, '..', 'aws');
  if (fs.existsSync(moduleRelative)) {
    return moduleRelative;
  }
  return path.resolve(process.cwd(), 'aws');
}

const AWS_DIR = resolveAwsDir();

function readAwsFile(relativePath: string): string {
  const fullPath = path.resolve(AWS_DIR, relativePath);
  if (!fullPath.startsWith(AWS_DIR + path.sep)) {
    throw new Error('Invalid asset path');
  }
  return fs.readFileSync(fullPath, 'utf-8');
}

export function getCloudFormationBundle(params?: {
  stackName?: string;
  region?: string;
  ownerEmail?: string;
  monthlyBudget?: number;
  enforceCognitoAuth?: boolean;
}): CloudFormationFile[] {
  const stackName = params?.stackName || 'url-shortener';
  const region = params?.region || 'us-east-1';
  const ownerEmail = params?.ownerEmail || 'you@example.com';
  const monthlyBudget = Number.isFinite(params?.monthlyBudget) ? Number(params?.monthlyBudget) : 5;
  const enforceCognitoAuth = params?.enforceCognitoAuth ?? true;

  const parametersJson = JSON.stringify(
    [
      {ParameterKey: 'ProjectName', ParameterValue: stackName},
      {ParameterKey: 'OwnerEmail', ParameterValue: ownerEmail},
      {ParameterKey: 'MonthlyBudgetUsd', ParameterValue: String(monthlyBudget)},
      {ParameterKey: 'LogRetentionDays', ParameterValue: '14'},
      {ParameterKey: 'EnforceCognitoAuth', ParameterValue: enforceCognitoAuth ? 'true' : 'false'},
      {ParameterKey: 'CleanupScheduleExpression', ParameterValue: 'cron(0 2 * * ? *)'},
      {ParameterKey: 'DynamoReadCapacity', ParameterValue: '5'},
      {ParameterKey: 'DynamoWriteCapacity', ParameterValue: '5'},
    ],
    null,
    2,
  );

  const deploySnippet = readAwsFile('deploy.sh')
    .replace('STACK_NAME="${STACK_NAME:-url-shortener}"', `STACK_NAME="\${STACK_NAME:-${stackName}}"`)
    .replace('AWS_REGION="${AWS_REGION:-us-east-1}"', `AWS_REGION="\${AWS_REGION:-${region}}"`)
    .replace('MONTHLY_BUDGET_USD="${MONTHLY_BUDGET_USD:-5}"', `MONTHLY_BUDGET_USD="\${MONTHLY_BUDGET_USD:-${monthlyBudget}}"`)
    .replace(
      'ENFORCE_COGNITO_AUTH="${ENFORCE_COGNITO_AUTH:-true}"',
      `ENFORCE_COGNITO_AUTH="\${ENFORCE_COGNITO_AUTH:-${enforceCognitoAuth ? 'true' : 'false'}}"`,
    );

  return [
    {
      id: 'template',
      path: 'aws/template.yaml',
      filename: 'template.yaml',
      language: 'yaml',
      title: 'CloudFormation Stack',
      description: 'Provisions CloudFront, S3 (OAC), DynamoDB, Cognito, 3 Lambdas + Function URLs, EventBridge Scheduler, SNS, CloudWatch alarms, and AWS Budgets.',
      content: readAwsFile('template.yaml'),
    },
    {
      id: 'parameters',
      path: 'aws/parameters.json',
      filename: 'parameters.json',
      language: 'json',
      title: 'Stack Parameters',
      description: 'Pre-filled CloudFormation parameters matching your custom values above.',
      content: parametersJson,
    },
    {
      id: 'deploy',
      path: 'aws/deploy.sh',
      filename: 'deploy.sh',
      language: 'bash',
      title: 'Deploy Script',
      description: 'Deploys the stack, uploads all 3 Python Lambda handlers, syncs dist/ to private S3, and invalidates CloudFront.',
      content: deploySnippet,
    },
    {
      id: 'teardown',
      path: 'aws/teardown.sh',
      filename: 'teardown.sh',
      language: 'bash',
      title: 'Teardown Script',
      description: 'Empties the S3 dashboard bucket, deletes the CloudFormation stack, and checks for leftover CloudWatch log groups.',
      content: readAwsFile('teardown.sh'),
    },
    {
      id: 'lambda-mgmt',
      path: 'aws/lambdas/management.py',
      filename: 'management.py',
      language: 'python',
      title: 'Management Lambda',
      description: 'Handles /api/links CRUD with URL scheme validation, conditional uniqueness check, and optional Cognito JWT enforcement.',
      content: readAwsFile('lambdas/management.py'),
    },
    {
      id: 'lambda-redirect',
      path: 'aws/lambdas/redirect.py',
      filename: 'redirect.py',
      language: 'python',
      title: 'Redirect Lambda',
      description: 'Handles /r/{code} with expiry verification, atomic DynamoDB counter updates, single SNS threshold alert, and 302 redirect.',
      content: readAwsFile('lambdas/redirect.py'),
    },
    {
      id: 'lambda-cleanup',
      path: 'aws/lambdas/cleanup.py',
      filename: 'cleanup.py',
      language: 'python',
      title: 'Cleanup Lambda',
      description: 'Scheduled daily via EventBridge to delete expired links and their DAY# statistics items.',
      content: readAwsFile('lambdas/cleanup.py'),
    },
    {
      id: 'readme',
      path: 'aws/README.md',
      filename: 'README.md',
      language: 'markdown',
      title: 'Deployment Notes',
      description: 'Quick-start commands and overview of the AWS bundle.',
      content: readAwsFile('README.md'),
    },
  ];
}
