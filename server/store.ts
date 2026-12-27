import crypto from 'node:crypto';
import type {
  CleanupResult,
  CloudWatchLogEntry,
  DailyStat,
  DashboardSummary,
  DynamoRecord,
  LinkMeta,
  SnsAlertEvent,
} from '../src/types.ts';

interface LinkEntity {
  code: string;
  destination: string;
  owner: string;
  createdAt: string;
  expiresAt: string | null;
  totalClicks: number;
  alertThreshold: number | null;
  alertSent: boolean;
}

const CODE_ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString();
}

function daysFromNowIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

function dateKey(offsetDays = 0): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function requestId(): string {
  return crypto.randomUUID().slice(0, 13);
}

export function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function isValidCode(code: string): boolean {
  return CODE_PATTERN.test(code);
}

export function generateShortCode(length = 7): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

class SingleTableStore {
  private links = new Map<string, LinkEntity>();
  private daily = new Map<string, Map<string, number>>();
  private alerts: SnsAlertEvent[] = [];
  private logs: CloudWatchLogEntry[] = [];
  private topicArn = 'arn:aws:sns:us-east-1:000000000000:url-shortener-click-alerts';

  constructor() {
    this.seedInitialData();
  }

  private seedInitialData(): void {
    const owner = process.env.OWNER_EMAIL || 'owner@example.com';

    const seeds: Array<{
      link: LinkEntity;
      history: Array<[number, number]>;
    }> = [
      {
        link: {
          code: 'my-portfolio',
          destination: 'https://bhupendra-cloud-engineer.vercel.app/',
          owner,
          createdAt: daysAgoIso(0),
          expiresAt: null,
          totalClicks: 0,
          alertThreshold: null,
          alertSent: false,
        },
        history: [],
      },
      {
        link: {
          code: 'aws-cfn',
          destination: 'https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/Welcome.html',
          owner,
          createdAt: daysAgoIso(6),
          expiresAt: daysFromNowIso(90),
          totalClicks: 0,
          alertThreshold: 50,
          alertSent: false,
        },
        history: [
          [-6, 4],
          [-5, 6],
          [-4, 5],
          [-3, 9],
          [-2, 8],
          [-1, 10],
          [0, 5],
        ],
      },
      {
        link: {
          code: 'launch-docs',
          destination: 'https://aws.amazon.com/serverless/',
          owner,
          createdAt: daysAgoIso(10),
          expiresAt: daysFromNowIso(60),
          totalClicks: 0,
          alertThreshold: 100,
          alertSent: false,
        },
        history: [
          [-6, 12],
          [-5, 18],
          [-4, 15],
          [-3, 21],
          [-2, 16],
          [-1, 19],
          [0, 7],
        ],
      },
      {
        link: {
          code: 'ddb-design',
          destination: 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-general-nosql-design.html',
          owner,
          createdAt: daysAgoIso(4),
          expiresAt: daysFromNowIso(30),
          totalClicks: 0,
          alertThreshold: 25,
          alertSent: false,
        },
        history: [
          [-4, 3],
          [-3, 5],
          [-2, 6],
          [-1, 4],
          [0, 4],
        ],
      },
      {
        link: {
          code: 'old-promo',
          destination: 'https://aws.amazon.com/free/',
          owner,
          createdAt: daysAgoIso(18),
          expiresAt: daysAgoIso(2),
          totalClicks: 0,
          alertThreshold: null,
          alertSent: false,
        },
        history: [
          [-6, 4],
          [-5, 3],
          [-4, 5],
          [-3, 2],
        ],
      },
    ];

    for (const seed of seeds) {
      this.links.set(seed.link.code, seed.link);
      const dayMap = new Map<string, number>();
      for (const [offset, count] of seed.history) {
        dayMap.set(dateKey(offset), count);
      }
      this.daily.set(seed.link.code, dayMap);
    }

    this.alerts.push({
      id: crypto.randomUUID(),
      timestamp: daysAgoIso(1),
      topicArn: this.topicArn,
      code: 'launch-docs',
      destination: 'https://aws.amazon.com/serverless/',
      threshold: 100,
      totalClicks: 0,
      message: 'Your short link /r/launch-docs reached 100 clicks (threshold: 100).',
      channel: 'SNS_EMAIL',
    });

    this.pushLog('cognito', 'INFO', 'Cognito User Pool architecture initialized (auth bypass active for preview UI).', 2, 200);
    this.pushLog('management', 'INFO', 'Loaded single-table DynamoDB store with 5 seed items and OwnerIndex.', 6, 200);
  }

  private toMeta(entity: LinkEntity): LinkMeta {
    const expired = Boolean(entity.expiresAt && new Date(entity.expiresAt).getTime() <= Date.now());
    return {
      ...entity,
      isExpired: expired,
      shortPath: `/r/${entity.code}`,
    };
  }

  public pushLog(
    fn: CloudWatchLogEntry['fn'],
    level: CloudWatchLogEntry['level'],
    message: string,
    durationMs: number,
    statusCode?: number,
  ): void {
    const logGroupMap: Record<CloudWatchLogEntry['fn'], string> = {
      management: '/aws/lambda/url-shortener-management',
      redirect: '/aws/lambda/url-shortener-redirect',
      cleanup: '/aws/lambda/url-shortener-cleanup',
      cognito: '/aws/cognito/url-shortener-owners',
    };
    this.logs.unshift({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      logGroup: logGroupMap[fn],
      fn,
      level,
      message,
      durationMs,
      statusCode,
      requestId: requestId(),
    });
    if (this.logs.length > 80) {
      this.logs.length = 80;
    }
  }

  public listLinks(): LinkMeta[] {
    return Array.from(this.links.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((l) => this.toMeta(l));
  }

  public getSummary(): DashboardSummary {
    const links = this.listLinks();
    const today = dateKey(0);
    let todayClicks = 0;
    for (const dayMap of this.daily.values()) {
      todayClicks += dayMap.get(today) || 0;
    }
    return {
      totalLinks: links.length,
      activeLinks: links.filter((l) => !l.isExpired).length,
      expiredLinks: links.filter((l) => l.isExpired).length,
      totalClicks: links.reduce((sum, l) => sum + l.totalClicks, 0),
      alertsTriggered: this.alerts.length,
      todayClicks,
    };
  }

  public createLink(input: {
    destination: string;
    alias?: string;
    expiresAt?: string | null;
    alertThreshold?: number | null;
    owner: string;
  }): {ok: true; link: LinkMeta} | {ok: false; status: number; error: string} {
    const start = Date.now();
    const destination = (input.destination || '').trim();
    if (!isValidHttpUrl(destination)) {
      this.pushLog('management', 'WARN', 'Rejected invalid URL scheme on POST /api/links.', Math.max(1, Date.now() - start), 400);
      return {ok: false, status: 400, error: 'Destination must be a valid HTTP or HTTPS URL.'};
    }

    const customAlias = (input.alias || '').trim();
    if (customAlias && !isValidCode(customAlias)) {
      this.pushLog('management', 'WARN', 'Rejected malformed custom alias on POST /api/links.', Math.max(1, Date.now() - start), 400);
      return {ok: false, status: 400, error: 'Custom alias must be 3-32 characters (letters, numbers, _ or -).'};
    }

    let code = customAlias;
    if (!code) {
      do {
        code = generateShortCode(7);
      } while (this.links.has(code));
    } else if (this.links.has(code)) {
      this.pushLog('management', 'WARN', `ConditionalCheckFailedException for code "${code}".`, Math.max(1, Date.now() - start), 409);
      return {ok: false, status: 409, error: `Short code "${code}" already exists.`};
    }

    let expiresAt: string | null = null;
    if (input.expiresAt) {
      const parsed = new Date(input.expiresAt);
      if (Number.isNaN(parsed.getTime())) {
        return {ok: false, status: 400, error: 'Invalid expiry date.'};
      }
      expiresAt = parsed.toISOString();
    }

    let alertThreshold: number | null = null;
    if (input.alertThreshold !== undefined && input.alertThreshold !== null && String(input.alertThreshold) !== '') {
      const parsedNum = Number(input.alertThreshold);
      if (!Number.isInteger(parsedNum) || parsedNum < 1) {
        return {ok: false, status: 400, error: 'Alert threshold must be a positive whole number.'};
      }
      alertThreshold = parsedNum;
    }

    const entity: LinkEntity = {
      code,
      destination,
      owner: input.owner,
      createdAt: new Date().toISOString(),
      expiresAt,
      totalClicks: 0,
      alertThreshold,
      alertSent: false,
    };

    this.links.set(code, entity);
    this.daily.set(code, new Map<string, number>());
    this.pushLog('management', 'INFO', `PutItem LINK#${code} / META (conditional uniqueness passed).`, Math.max(2, Date.now() - start), 201);
    return {ok: true, link: this.toMeta(entity)};
  }

  public getStats(code: string): {link: LinkMeta; daily: DailyStat[]; dynamoRecords: DynamoRecord[]} | null {
    const start = Date.now();
    const entity = this.links.get(code);
    if (!entity) {
      this.pushLog('management', 'WARN', `Stats requested for unknown code "${code}".`, Math.max(1, Date.now() - start), 404);
      return null;
    }

    const dayMap = this.daily.get(code) || new Map<string, number>();
    const daily: DailyStat[] = Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, clicks]) => ({date, clicks}));

    // Ensure at least the last 7 days exist in chart timeline
    const existingDates = new Set(daily.map((d) => d.date));
    const paddedDaily: DailyStat[] = [];
    for (let i = -6; i <= 0; i += 1) {
      const dk = dateKey(i);
      paddedDaily.push({date: dk, clicks: existingDates.has(dk) ? dayMap.get(dk) || 0 : 0});
    }
    for (const d of daily) {
      if (!paddedDaily.some((p) => p.date === d.date)) {
        paddedDaily.push(d);
      }
    }
    paddedDaily.sort((a, b) => a.date.localeCompare(b.date));

    const dynamoRecords = this.getDynamoRecordsForCode(code);
    this.pushLog('management', 'INFO', `Query LINK#${code} returned ${dynamoRecords.length} DynamoDB items.`, Math.max(2, Date.now() - start), 200);
    return {
      link: this.toMeta(entity),
      daily: paddedDaily,
      dynamoRecords,
    };
  }

  public deleteLink(code: string): {deleted: boolean; removedItems: number} {
    const start = Date.now();
    if (!this.links.has(code)) {
      return {deleted: false, removedItems: 0};
    }
    const dayMap = this.daily.get(code);
    const statCount = dayMap ? dayMap.size : 0;
    this.links.delete(code);
    this.daily.delete(code);
    this.pushLog('management', 'INFO', `BatchWriteItem deleted LINK#${code} (${1 + statCount} records).`, Math.max(2, Date.now() - start), 200);
    return {deleted: true, removedItems: 1 + statCount};
  }

  public recordClick(code: string, options?: {count?: number; dayOffset?: number}): {
    found: boolean;
    expired: boolean;
    link?: LinkMeta;
    todayClicks?: number;
    alertTriggered: boolean;
    durationMs: number;
  } {
    const start = Date.now();
    const entity = this.links.get(code);
    if (!entity) {
      this.pushLog('redirect', 'WARN', `GET /r/${code} -> 404 (not found).`, Math.max(1, Date.now() - start), 404);
      return {found: false, expired: false, alertTriggered: false, durationMs: Math.max(1, Date.now() - start)};
    }

    if (entity.expiresAt && new Date(entity.expiresAt).getTime() <= Date.now()) {
      this.pushLog('redirect', 'INFO', `GET /r/${code} -> 404 (expired link blocked immediately).`, Math.max(1, Date.now() - start), 404);
      return {found: true, expired: true, link: this.toMeta(entity), alertTriggered: false, durationMs: Math.max(1, Date.now() - start)};
    }

    const inc = Math.max(1, Math.min(25, Math.floor(options?.count ?? 1)));
    const targetDate = dateKey(options?.dayOffset ?? 0);

    entity.totalClicks += inc;
    let dayMap = this.daily.get(code);
    if (!dayMap) {
      dayMap = new Map<string, number>();
      this.daily.set(code, dayMap);
    }
    const nextDay = (dayMap.get(targetDate) || 0) + inc;
    dayMap.set(targetDate, nextDay);

    let alertTriggered = false;
    if (entity.alertThreshold !== null && !entity.alertSent && entity.totalClicks >= entity.alertThreshold) {
      entity.alertSent = true;
      alertTriggered = true;
      const alert: SnsAlertEvent = {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        topicArn: this.topicArn,
        code: entity.code,
        destination: entity.destination,
        threshold: entity.alertThreshold,
        totalClicks: entity.totalClicks,
        message: `Your short link /r/${entity.code} reached ${entity.totalClicks} clicks (threshold: ${entity.alertThreshold}).`,
        channel: 'SNS_EMAIL',
      };
      this.alerts.unshift(alert);
      this.pushLog('redirect', 'INFO', `Published single SNS alert for /r/${entity.code} at ${entity.totalClicks} clicks.`, 4, 302);
    }

    const durationMs = Math.max(2, Date.now() - start);
    this.pushLog(
      'redirect',
      'INFO',
      `GET /r/${code} -> 302 (atomic +${inc}, total=${entity.totalClicks}, day=${targetDate}).`,
      durationMs,
      302,
    );

    return {
      found: true,
      expired: false,
      link: this.toMeta(entity),
      todayClicks: nextDay,
      alertTriggered,
      durationMs,
    };
  }

  public runCleanup(): CleanupResult {
    const start = Date.now();
    const now = Date.now();
    const scannedLinks = this.links.size;
    const deletedCodes: string[] = [];
    let deletedStatRecords = 0;

    for (const [code, entity] of Array.from(this.links.entries())) {
      if (entity.expiresAt && new Date(entity.expiresAt).getTime() <= now) {
        const statsCount = this.daily.get(code)?.size || 0;
        deletedStatRecords += statsCount;
        this.links.delete(code);
        this.daily.delete(code);
        deletedCodes.push(code);
      }
    }

    const durationMs = Math.max(3, Date.now() - start);
    const message =
      deletedCodes.length === 0
        ? `Scanned ${scannedLinks} links. No expired links found.`
        : `Deleted ${deletedCodes.length} expired link${deletedCodes.length === 1 ? '' : 's'} and ${deletedStatRecords} daily stat record${deletedStatRecords === 1 ? '' : 's'}.`;

    this.pushLog('cleanup', 'INFO', `EventBridge daily cleanup finished: ${message}`, durationMs, 200);

    return {
      executedAt: new Date().toISOString(),
      scannedLinks,
      deletedLinks: deletedCodes.length,
      deletedStatRecords,
      deletedCodes,
      message,
    };
  }

  public getDynamoRecordsForCode(code: string): DynamoRecord[] {
    const entity = this.links.get(code);
    if (!entity) return [];
    const records: DynamoRecord[] = [
      {
        PK: `LINK#${entity.code}`,
        SK: 'META',
        EntityType: 'LINK_META',
        Owner: entity.owner,
        CreatedAt: entity.createdAt,
        Destination: entity.destination,
        ExpiresAt: entity.expiresAt,
        TotalClicks: entity.totalClicks,
        AlertThreshold: entity.alertThreshold,
        AlertSent: entity.alertSent,
      },
    ];
    const dayMap = this.daily.get(code);
    if (dayMap) {
      for (const [date, count] of Array.from(dayMap.entries()).sort(([a], [b]) => b.localeCompare(a))) {
        records.push({
          PK: `LINK#${entity.code}`,
          SK: `DAY#${date}`,
          EntityType: 'DAILY_STAT',
          Date: date,
          ClickCount: count,
        });
      }
    }
    return records;
  }

  public getAllDynamoRecords(): DynamoRecord[] {
    const records: DynamoRecord[] = [];
    for (const code of this.links.keys()) {
      records.push(...this.getDynamoRecordsForCode(code));
    }
    return records;
  }

  public getEvents(): {alerts: SnsAlertEvent[]; logs: CloudWatchLogEntry[]} {
    return {
      alerts: this.alerts,
      logs: this.logs,
    };
  }
}

export const store = new SingleTableStore();
