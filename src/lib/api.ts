import type {
  CleanupResult,
  CloudFormationFile,
  CognitoArchitectureInfo,
  DashboardSummary,
  DynamoRecord,
  EventsResponse,
  LinkMeta,
  LinkStatsResponse,
  RedirectInspectResult,
} from '../types.ts';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export function fetchLinks(): Promise<{links: LinkMeta[]; summary: DashboardSummary}> {
  return requestJson('/api/links');
}

export function createLink(payload: {
  destination: string;
  alias?: string;
  expiresAt?: string;
  alertThreshold?: number | null;
}): Promise<{link: LinkMeta; summary: DashboardSummary}> {
  return requestJson('/api/links', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchLinkStats(code: string): Promise<LinkStatsResponse> {
  return requestJson(`/api/links/${encodeURIComponent(code)}/stats`);
}

export function deleteLink(code: string): Promise<{deleted: string; removedItems: number; summary: DashboardSummary}> {
  return requestJson(`/api/links/${encodeURIComponent(code)}`, {
    method: 'DELETE',
  });
}

export async function inspectRedirect(code: string): Promise<RedirectInspectResult> {
  const res = await fetch(`/r/${encodeURIComponent(code)}?mode=inspect`, {
    cache: 'no-store',
  });
  const data = (await res.json()) as RedirectInspectResult;
  return data;
}

export function simulateClicks(
  code: string,
  count = 1,
  dayOffset = 0,
): Promise<{
  found: boolean;
  expired: boolean;
  link: LinkMeta;
  todayClicks: number;
  alertTriggered: boolean;
  durationMs: number;
  summary: DashboardSummary;
}> {
  return requestJson(`/api/simulate/click/${encodeURIComponent(code)}`, {
    method: 'POST',
    body: JSON.stringify({count, dayOffset}),
  });
}

export function runCleanup(): Promise<CleanupResult & {summary: DashboardSummary; links: LinkMeta[]}> {
  return requestJson('/api/cleanup', {method: 'POST'});
}

export function fetchEvents(): Promise<EventsResponse> {
  return requestJson('/api/events');
}

export function fetchDynamoTable(): Promise<{
  tableName: string;
  gsiName: string;
  records: DynamoRecord[];
}> {
  return requestJson('/api/dynamodb');
}

export function fetchCognitoArchitecture(): Promise<CognitoArchitectureInfo> {
  return requestJson('/api/architecture/cognito');
}

export function fetchCloudFormationFiles(params: {
  stackName: string;
  region: string;
  ownerEmail: string;
  monthlyBudget: number;
  enforceCognitoAuth: boolean;
}): Promise<{files: CloudFormationFile[]}> {
  const qs = new URLSearchParams({
    stackName: params.stackName,
    region: params.region,
    ownerEmail: params.ownerEmail,
    monthlyBudget: String(params.monthlyBudget),
    enforceCognitoAuth: String(params.enforceCognitoAuth),
  });
  return requestJson(`/api/cloudformation/files?${qs.toString()}`);
}
