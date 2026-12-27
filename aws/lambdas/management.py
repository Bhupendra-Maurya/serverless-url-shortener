"""Management Lambda handler (Python 3.13).

Handles:
  POST   /api/links
  GET    /api/links
  GET    /api/links/{code}/stats
  DELETE /api/links/{code}

Supports Cognito JWT verification toggle via ENFORCE_COGNITO_AUTH env var
(defaults to true in CloudFormation).
"""
import base64
import json
import os
import re
import secrets
import string
from datetime import datetime, timezone
from decimal import Decimal
from urllib.parse import urlparse

import boto3
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ["TABLE_NAME"])
OWNER_INDEX = os.environ.get("OWNER_INDEX_NAME", "OwnerIndex")
ENFORCE_COGNITO = os.environ.get("ENFORCE_COGNITO_AUTH", "true").lower() == "true"
DEFAULT_OWNER = os.environ.get("DEFAULT_OWNER", "owner@example.com")
CODE_RE = re.compile(r"^[a-zA-Z0-9_-]{3,32}$")
ALPHABET = string.ascii_letters + string.digits


class DecimalEncoder(json.JSONEncoder):
    def default(self, obj):
        if isinstance(obj, Decimal):
            return int(obj) if obj % 1 == 0 else float(obj)
        return super().default(obj)


def response(status, body):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, cls=DecimalEncoder),
    }


def extract_owner(headers):
    if not ENFORCE_COGNITO:
        return DEFAULT_OWNER, None
    auth = headers.get("authorization") or headers.get("Authorization") or ""
    if not auth.startswith("Bearer "):
        return None, "Missing Authorization Bearer token"
    token = auth.split(" ", 1)[1].strip()
    parts = token.split(".")
    if len(parts) != 3:
        return None, "Malformed JWT"
    # NOTE: In production, verify the RS256 signature against Cognito JWKS using
    # a bundled library (e.g. PyJWT[crypto] or python-jose) before trusting claims.
    padded = parts[1] + "=" * (-len(parts[1]) % 4)
    claims = json.loads(base64.urlsafe_b64decode(padded.encode("utf-8")))
    expected_iss = f"https://cognito-idp.{os.environ.get('AWS_REGION')}.amazonaws.com/{os.environ.get('COGNITO_USER_POOL_ID')}"
    if claims.get("iss") != expected_iss or claims.get("aud") != os.environ.get("COGNITO_CLIENT_ID"):
        return None, "Invalid token issuer or audience"
    return claims.get("sub") or claims.get("email"), None


def is_valid_http_url(value):
    try:
        parsed = urlparse(value)
        return parsed.scheme in ("http", "https") and bool(parsed.netloc)
    except ValueError:
        return False


def generate_code(length=7):
    return "".join(secrets.choice(ALPHABET) for _ in range(length))


def lambda_handler(event, context):
    http = event.get("requestContext", {}).get("http", {})
    method = http.get("method", "GET").upper()
    path = http.get("path", "/")
    headers = event.get("headers") or {}

    owner, auth_err = extract_owner(headers)
    if auth_err:
        return response(401, {"error": auth_err})

    if method == "POST" and path == "/api/links":
        payload = json.loads(event.get("body") or "{}")
        destination = (payload.get("destination") or "").strip()
        if not is_valid_http_url(destination):
            return response(400, {"error": "Destination must be a valid HTTP or HTTPS URL."})

        custom_alias = (payload.get("alias") or "").strip()
        if custom_alias and not CODE_RE.match(custom_alias):
            return response(400, {"error": "Alias must be 3-32 characters (letters, numbers, _ or -)."})

        code = custom_alias or generate_code()
        now_iso = datetime.now(timezone.utc).isoformat()
        expires_at = payload.get("expiresAt") or None
        threshold = payload.get("alertThreshold")
        if threshold is not None:
            threshold = int(threshold)
            if threshold < 1:
                return response(400, {"error": "Alert threshold must be a positive integer."})

        item = {
            "PK": f"LINK#{code}",
            "SK": "META",
            "EntityType": "LINK_META",
            "Code": code,
            "Destination": destination,
            "Owner": owner,
            "CreatedAt": now_iso,
            "ExpiresAt": expires_at,
            "TotalClicks": 0,
            "AlertThreshold": threshold,
            "AlertSent": False,
        }
        try:
            table.put_item(
                Item=item,
                ConditionExpression="attribute_not_exists(PK)",
            )
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                return response(409, {"error": "Short code already exists."})
            raise
        return response(201, {"link": item})

    if method == "GET" and path == "/api/links":
        res = table.query(
            IndexName=OWNER_INDEX,
            KeyConditionExpression=Key("Owner").eq(owner),
            ScanIndexForward=False,
        )
        return response(200, {"links": res.get("Items", [])})

    stats_match = re.match(r"^/api/links/([a-zA-Z0-9_-]+)/stats$", path)
    if method == "GET" and stats_match:
        code = stats_match.group(1)
        meta = table.get_item(Key={"PK": f"LINK#{code}", "SK": "META"}).get("Item")
        if not meta:
            return response(404, {"error": "Link not found."})
        if meta.get("Owner") != owner:
            return response(403, {"error": "Forbidden."})
        daily_res = table.query(
            KeyConditionExpression=Key("PK").eq(f"LINK#{code}") & Key("SK").begins_with("DAY#"),
        )
        return response(200, {"link": meta, "daily": daily_res.get("Items", [])})

    del_match = re.match(r"^/api/links/([a-zA-Z0-9_-]+)$", path)
    if method == "DELETE" and del_match:
        code = del_match.group(1)
        meta = table.get_item(Key={"PK": f"LINK#{code}", "SK": "META"}).get("Item")
        if not meta:
            return response(404, {"error": "Link not found."})
        if meta.get("Owner") != owner:
            return response(403, {"error": "Forbidden."})
        records = table.query(
            KeyConditionExpression=Key("PK").eq(f"LINK#{code}"),
            ProjectionExpression="PK, SK",
        ).get("Items", [])
        with table.batch_writer() as batch:
            for rec in records:
                batch.delete_item(Key={"PK": rec["PK"], "SK": rec["SK"]})
        return response(200, {"deleted": code, "removedItems": len(records)})

    return response(404, {"error": "Route not found."})
