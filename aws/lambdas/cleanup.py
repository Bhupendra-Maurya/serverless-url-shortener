"""Daily Cleanup Lambda handler (Python 3.13).

Triggered once per day by Amazon EventBridge Scheduler.
Finds expired LINK#* / META records and removes them along with their DAY#* stats.
"""
import json
import os
from datetime import datetime, timezone

import boto3
from boto3.dynamodb.conditions import Attr, Key

dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ["TABLE_NAME"])


def lambda_handler(event, context):
    now_iso = datetime.now(timezone.utc).isoformat()
    deleted_links = 0
    deleted_items = 0

    scan_kwargs = {
        "FilterExpression": (
            Attr("SK").eq("META")
            & Attr("ExpiresAt").exists()
            & Attr("ExpiresAt").ne(None)
            & Attr("ExpiresAt").lte(now_iso)
        )
    }

    while True:
        res = table.scan(**scan_kwargs)
        for item in res.get("Items", []):
            pk = item["PK"]
            related = table.query(
                KeyConditionExpression=Key("PK").eq(pk),
                ProjectionExpression="PK, SK",
            ).get("Items", [])
            with table.batch_writer() as batch:
                for rec in related:
                    batch.delete_item(Key={"PK": rec["PK"], "SK": rec["SK"]})
            deleted_links += 1
            deleted_items += len(related)

        if "LastEvaluatedKey" not in res:
            break
        scan_kwargs["ExclusiveStartKey"] = res["LastEvaluatedKey"]

    summary = {
        "executedAt": now_iso,
        "deletedLinks": deleted_links,
        "deletedItems": deleted_items,
    }
    print(json.dumps({"level": "INFO", "event": "cleanup_complete", **summary}))
    return summary
