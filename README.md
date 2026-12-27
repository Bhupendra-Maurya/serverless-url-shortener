# Serverless URL Shortener with Click Analytics

A URL shortening service built entirely on AWS serverless services. It creates short links, redirects visitors, counts clicks, expires old links and notifies the owner when a link reaches a chosen number of clicks.

## Contents

1. Objectives and scope
2. Architecture
3. Infrastructure components
4. Request flows
5. Data model
6. API overview
7. Security
8. Reliability and performance
9. Monitoring
10. Cost management


## 1. Objectives and scope

**Objectives**

- Run with no servers to provision or patch.
- Keep running costs at or near zero for low traffic.
- Define all infrastructure as code so the environment is repeatable.
- Apply least-privilege access between components.

**Features**

- Create short links, with an optional custom alias and expiry date.
- Redirect visitors to the original address.
- View total and daily click counts per link.
- Receive an email when a link reaches its click threshold.

**Out of scope for the first release:** custom domains, team accounts and visitor-level tracking.

## 2. Architecture

![Architecture Diagram](/public/architecture-diagram.png)
CloudFront is the single public entry point. The redirect path and the management path use separate functions, so each has its own permissions, limits and logs.

## 3. Infrastructure components

| Service | Role | Key configuration |
|---|---|---|
| CloudFront | Entry point, HTTPS, routing | Caching disabled for `/api/*` and `/r/*` |
| S3 | Hosts the dashboard | Public access blocked; read through Origin Access Control |
| Lambda Function URLs | HTTPS endpoints for the functions | One for management, one for redirects |
| Lambda | Application logic | Three functions, short timeouts, separate IAM roles |
| DynamoDB | Links and statistics | Provisioned capacity within the always-free allowance |
| Cognito | Owner sign-in | Self-registration disabled |
| EventBridge Scheduler | Daily cleanup | One schedule |
| SNS | Click alerts | One topic with a confirmed email subscription |
| CloudWatch | Logs, metrics, alarms | 14-day log retention |

## 4. Request flows

**Creating a link**

1. The owner signs in through Cognito and receives a token.
2. The dashboard sends the destination address and options to the management function.
3. The function verifies the token and validates the address, allowing only HTTP and HTTPS.
4. It writes the link with a condition that the short code does not already exist.
5. The short link is returned to the dashboard.

**Redirecting a visitor**

1. A visitor opens a short link.
2. The redirect function looks up the short code.
3. Unknown or expired codes return a "not found" response.
4. The function increments the total and daily counters atomically.
5. It returns a temporary (302) redirect, so later visits still reach the service and are counted.
6. If the total has just reached the threshold, it publishes one alert to SNS.

**Cleaning up**

Once a day, the cleanup function finds expired links and removes them with their statistics. Expiry is also checked at redirect time, so an expired link stops working immediately.

## 5. Data model

A single DynamoDB table holds both record types.

| Record | Partition key | Sort key | Attributes |
|---|---|---|---|
| Link | `LINK#<code>` | `META` | destination, owner, created date, expiry, total clicks, alert threshold |
| Daily statistics | `LINK#<code>` | `DAY#<date>` | click count |

A secondary index on owner and creation date lets the dashboard list an owner's links. The index consumes its own capacity, which counts toward the free allowance.

## 6. API overview

| Method | Path | Purpose | Sign-in |
|---|---|---|---|
| POST | `/api/links` | Create a link | Required |
| GET | `/api/links` | List your links | Required |
| GET | `/api/links/{code}/stats` | View click statistics | Required |
| DELETE | `/api/links/{code}` | Delete a link | Required |
| GET | `/r/{code}` | Redirect to destination | Not required |

## 7. Security

- Function URLs are publicly reachable, so the management function verifies the Cognito token on every request.
- The management function also checks that the requester owns the link.
- Each function's IAM role grants only the actions and resources it needs.
- All traffic uses HTTPS.
- No visitor IP addresses or personal data are stored.
- Secrets and account identifiers are kept out of the repository.

**Known limitation:** the Function URLs can be called directly, bypassing CloudFront. A later release should restrict this and add rate limiting.

## 8. Reliability and performance

- Lambda scales with demand, within account concurrency limits.
- Atomic counter updates prevent lost clicks under concurrent traffic.
- If an alert fails to publish, the redirect still succeeds.
- DynamoDB point-in-time recovery is optional and billed separately.
- Cold starts may add delay to the first request after an idle period.

## 9. Monitoring

- Structured logs for every function, without tokens or personal data.
- Alarms on function errors, throttled requests and DynamoDB throttling.
- A billing budget with email alerts.

## 10. Cost management

Low-traffic use should cost little or nothing, but this is not guaranteed. Always-free limits differ by service, and usage beyond them consumes credits or is billed, depending on the account plan. Check the current AWS Free Tier and pricing pages before deployment.
