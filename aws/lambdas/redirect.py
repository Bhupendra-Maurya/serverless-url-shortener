"""Redirect Lambda handler (Python 3.13).

Handles:
  GET /r/{code}

Performs:
  1. Looks up LINK#<code> / META
  2. Returns 404 if missing or expired
  3. Atomically increments TotalClicks and DAY#<YYYY-MM-DD>
  4. Publishes one SNS alert if threshold is reached (errors do not block 302)
  5. Returns HTTP 302 redirect (so future clicks remain counted)
"""
import json
import os
import re
from datetime import datetime, timezone

import boto3
from botocore.exceptions import ClientError

dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ["TABLE_NAME"])
sns = boto3.client("sns")
ALERT_TOPIC_ARN = os.environ["ALERT_TOPIC_ARN"]


def lambda_handler(event, context):
    path = event.get("requestContext", {}).get("http", {}).get("path", "")
    match = re.match(r"^/r/([a-zA-Z0-9_-]{1,64})$", path)
    if not match:
        return {"statusCode": 404, "body": json.dumps({"error": "Not found"})}

    code = match.group(1)
    now = datetime.now(timezone.utc)
    meta = table.get_item(Key={"PK": f"LINK#{code}", "SK": "META"}).get("Item")
    if not meta:
        return {"statusCode": 404, "body": json.dumps({"error": "Link not found"})}

    expires_at = meta.get("ExpiresAt")
    if expires_at and datetime.fromisoformat(expires_at.replace("Z", "+00:00")) <= now:
        return {"statusCode": 404, "body": json.dumps({"error": "Link expired"})}

    # Atomic increment of total clicks
    updated = table.update_item(
        Key={"PK": f"LINK#{code}", "SK": "META"},
        UpdateExpression="ADD TotalClicks :inc",
        ExpressionAttributeValues={":inc": 1},
        ReturnValues="ALL_NEW",
    )["Attributes"]

    # Atomic increment of daily counter
    day_key = now.strftime("%Y-%m-%d")
    table.update_item(
        Key={"PK": f"LINK#{code}", "SK": f"DAY#{day_key}"},
        UpdateExpression="SET EntityType = :et, #d = :day ADD ClickCount :inc",
        ExpressionAttributeNames={"#d": "Date"},
        ExpressionAttributeValues={":et": "DAILY_STAT", ":day": day_key, ":inc": 1},
    )

    total_clicks = int(updated.get("TotalClicks", 0))
    threshold = updated.get("AlertThreshold")
    if threshold is not None and not updated.get("AlertSent") and total_clicks >= int(threshold):
        try:
            table.update_item(
                Key={"PK": f"LINK#{code}", "SK": "META"},
                UpdateExpression="SET AlertSent = :true",
                ConditionExpression="attribute_not_exists(AlertSent) OR AlertSent = :false",
                ExpressionAttributeValues={":true": True, ":false": False},
            )
            sns.publish(
                TopicArn=ALERT_TOPIC_ARN,
                Subject=f"Click threshold reached for /{code}",
                Message=(
                    f"Your short link /r/{code} reached {total_clicks} clicks "
                    f"(threshold: {threshold}).\nDestination: {updated['Destination']}"
                ),
            )
        except ClientError as exc:
            # Never fail a visitor redirect if alert delivery fails
            print(json.dumps({"level": "WARN", "event": "sns_alert_skipped", "reason": str(exc)}))

    return {
        "statusCode": 302,
        "headers": {
            "Location": updated["Destination"],
            "Cache-Control": "no-store, no-cache, must-revalidate",
        },
        "body": "",
    }
