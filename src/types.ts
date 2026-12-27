export interface LinkMeta {
  code: string;
  destination: string;
  owner: string;
  createdAt: string;
  expiresAt: string | null;
  totalClicks: number;
  alertThreshold: number | null;
  alertSent: boolean;
  isExpired?: boolean;
  shortPath: string;
}

export interface DailyStat {
  date: string;
  clicks: number;
}

export interface LinkStatsResponse {
  link: LinkMeta;
  daily: DailyStat[];
  dynamoRecords: DynamoRecord[];
}

export interface DynamoRecord {
  PK: string;
  SK: string;
  EntityType: 'LINK_META' | 'DAILY_STAT';
  Owner?: string;
  CreatedAt?: string;
  Destination?: string;
  ExpiresAt?: string | null;
  TotalClicks?: number;
  AlertThreshold?: number | null;
  AlertSent?: boolean;
  Date?: string;
  ClickCount?: number;
}

export interface SnsAlertEvent {
  id: string;
  timestamp: string;
  topicArn: string;
  code: string;
  destination: string;
  threshold: number;
  totalClicks: number;
  message: string;
  channel: 'SNS_EMAIL';
}

export interface CloudWatchLogEntry {
  id: string;
  timestamp: string;
  logGroup: string;
  fn: 'management' | 'redirect' | 'cleanup' | 'cognito';
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
  durationMs: number;
  statusCode?: number;
  requestId: string;
}

export interface EventsResponse {
  alerts: SnsAlertEvent[];
  logs: CloudWatchLogEntry[];
}

export interface CleanupResult {
  executedAt: string;
  scannedLinks: number;
  deletedLinks: number;
  deletedStatRecords: number;
  deletedCodes: string[];
  message: string;
}

export interface RedirectInspectResult {
  code: string;
  statusCode: 302 | 404;
  location?: string;
  reason?: string;
  totalClicks?: number;
  todayClicks?: number;
  alertTriggered?: boolean;
  threshold?: number | null;
  headers: Record<string, string>;
  durationMs: number;
}

export interface CognitoArchitectureInfo {
  enabledForEnforcingAuth: boolean;
  mode: 'architectural_reference';
  userPoolIdPlaceholder: string;
  clientIdPlaceholder: string;
  region: string;
  selfRegistration: 'disabled';
  tokenUse: 'id';
  issuerUrlTemplate: string;
  ownerAttribute: string;
  note: string;
  verificationSteps: string[];
}

export interface CloudFormationFile {
  id: string;
  path: string;
  filename: string;
  language: 'yaml' | 'bash' | 'python' | 'json' | 'markdown';
  title: string;
  description: string;
  content: string;
}

export interface DashboardSummary {
  totalLinks: number;
  activeLinks: number;
  expiredLinks: number;
  totalClicks: number;
  alertsTriggered: number;
  todayClicks: number;
}
