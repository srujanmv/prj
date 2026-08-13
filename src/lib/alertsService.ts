/**
 * Store for the Alerts Center.
 *
 * User-created watches (from chat or the Alerts Center form) live in
 * localStorage. Platform alerts are seeded from INITIAL_ALERTS. Read state,
 * trigger state, and notification preferences are persisted so the sidebar
 * badge, header popover, and Alerts Center stay in sync.
 */

import { AlertItem, RiskSeverity } from '../types';
import { INITIAL_ALERTS } from '../data/mockData';
import { getHoldings } from './portfolioService';

const ALERTS_KEY = 'bs-user-alerts';
const READ_KEY = 'bs-alert-read-map';
const PREFS_KEY = 'bs-alert-prefs';

/** Fired after an alert is created, removed, read, or triggered. */
export const USER_ALERTS_UPDATED_EVENT = 'bs-user-alerts-updated';

const MAX_ALERTS = 40;
const MAX_CAPITAL_LOSS = 3;

export type AlertConditionType = 'price_below' | 'price_above' | 'risk_above' | 'risk_below';

export interface UserAlert {
  id: string;
  subject: string;
  subjectType: 'stock' | 'risk-index';
  condition: AlertConditionType;
  threshold: number;
  referenceValue?: number;
  lastValue?: number;
  createdAt: string;
  triggered: boolean;
  triggeredAt?: string;
  read?: boolean;
}

export interface CreateAlertInput {
  subject: string;
  subjectType: 'stock' | 'risk-index';
  condition: AlertConditionType;
  threshold: number;
  referenceValue?: number;
}

export interface AlertPreferences {
  emailAlerts: boolean;
  pushAlerts: boolean;
  criticalOnlyAlerts: boolean;
}

export interface LiveAlertValues {
  quotes: Record<string, number>;
  riskScores: Record<string, number>;
}

const DEFAULT_PREFS: AlertPreferences = {
  emailAlerts: true,
  pushAlerts: true,
  criticalOnlyAlerts: false
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    /* corrupted entry — start clean */
  }
  return fallback;
}

function notify(): void {
  window.dispatchEvent(new CustomEvent(USER_ALERTS_UPDATED_EVENT));
}

function readAlerts(): UserAlert[] {
  const rows = readJson<UserAlert[]>(ALERTS_KEY, []);
  if (!Array.isArray(rows)) return [];
  return rows.filter((a) => a && typeof a.id === 'string' && typeof a.subject === 'string');
}

function persist(alerts: UserAlert[], emit = true): void {
  localStorage.setItem(ALERTS_KEY, JSON.stringify(alerts.slice(0, MAX_ALERTS)));
  if (emit) notify();
}

function defaultReadMap(): Record<string, boolean> {
  const seed: Record<string, boolean> = {};
  for (const a of INITIAL_ALERTS) seed[a.id] = a.read;
  return seed;
}

function readMap(): Record<string, boolean> {
  const stored = readJson<Record<string, boolean> | null>(READ_KEY, null);
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) return stored;
  return defaultReadMap();
}

function persistReadMap(map: Record<string, boolean>): void {
  localStorage.setItem(READ_KEY, JSON.stringify(map));
  notify();
}

function conditionMet(alert: UserAlert, value: number): boolean {
  if (alert.condition === 'price_below' || alert.condition === 'risk_below') {
    return value < alert.threshold;
  }
  return value > alert.threshold;
}

function matchRiskScore(scores: Record<string, number>, subject: string): number | undefined {
  const needle = subject.toLowerCase().trim();
  if (!needle) return undefined;
  if (Number.isFinite(scores[needle])) return scores[needle];
  const hit = Object.entries(scores).find(([name]) => name.includes(needle) || needle.includes(name));
  return hit ? hit[1] : undefined;
}

export function isUserAlertId(id: string): boolean {
  return id.startsWith('ua-');
}

export function getUserAlerts(): UserAlert[] {
  return readAlerts();
}

export function getAlertPreferences(): AlertPreferences {
  const stored = readJson<Partial<AlertPreferences> | null>(PREFS_KEY, null);
  return { ...DEFAULT_PREFS, ...(stored || {}) };
}

export function setAlertPreferences(next: Partial<AlertPreferences>): AlertPreferences {
  const merged = { ...getAlertPreferences(), ...next };
  localStorage.setItem(PREFS_KEY, JSON.stringify(merged));
  notify();
  return merged;
}

export function createUserAlert(input: CreateAlertInput): UserAlert {
  const alert: UserAlert = {
    id: `ua-${Date.now()}`,
    subject: input.subjectType === 'stock' ? input.subject.toUpperCase() : input.subject.trim(),
    subjectType: input.subjectType,
    condition: input.condition,
    threshold: Number(input.threshold),
    referenceValue: input.referenceValue,
    lastValue: input.referenceValue,
    createdAt: new Date().toISOString(),
    triggered: false,
    read: false
  };
  if (
    input.referenceValue !== undefined &&
    Number.isFinite(input.referenceValue) &&
    conditionMet(alert, input.referenceValue)
  ) {
    alert.triggered = true;
    alert.triggeredAt = alert.createdAt;
  }
  persist([alert, ...readAlerts()]);
  return alert;
}

export function removeUserAlert(id: string): void {
  persist(readAlerts().filter((a) => a.id !== id));
}

export function clearUserAlerts(): void {
  persist([]);
}

export function describeCondition(alert: UserAlert): string {
  const isPrice = alert.subjectType === 'stock';
  const threshold = Number(alert.threshold);
  const value = isPrice
    ? `$${(Number.isFinite(threshold) ? threshold : 0).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })}`
    : `${Number.isFinite(threshold) ? threshold : 0}%`;

  switch (alert.condition) {
    case 'price_below':
    case 'risk_below':
      return `drops below ${value}`;
    case 'price_above':
    case 'risk_above':
    default:
      return `rises above ${value}`;
  }
}

export function describeUserAlert(alert: UserAlert): string {
  const subject = alert.subjectType === 'stock' ? `$${alert.subject}` : `${alert.subject} risk index`;
  return `${subject} ${describeCondition(alert)}`;
}

function severityFor(alert: UserAlert): RiskSeverity {
  if (alert.triggered) return 'critical';
  if (alert.condition === 'price_below' || alert.condition === 'risk_above') return 'high';
  return 'medium';
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return 'Just now';
  const diffMs = Date.now() - then;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  return `${Math.floor(hours / 24)} day(s) ago`;
}

function formatLiveValue(alert: UserAlert, value: number): string {
  return alert.subjectType === 'stock' ? `$${value.toFixed(2)}` : `${Math.round(value)}%`;
}

export function toAlertItem(alert: UserAlert): AlertItem {
  const live = Number.isFinite(alert.lastValue as number)
    ? alert.lastValue
    : Number.isFinite(alert.referenceValue as number)
      ? alert.referenceValue
      : undefined;
  const liveText =
    live !== undefined
      ? ` Latest ${alert.subjectType === 'stock' ? 'price' : 'index'}: ${formatLiveValue(alert, live)}.`
      : '';
  const triggerText = alert.triggered
    ? ` Condition met${alert.triggeredAt ? ` ${relativeTime(alert.triggeredAt)}` : ''}.`
    : ' This watch is active and checked against the live feed.';

  return {
    id: alert.id,
    title: `${alert.triggered ? 'TRIGGERED' : 'Watch'}: ${describeUserAlert(alert)}`,
    severity: severityFor(alert),
    message: `You asked Black Swan to notify you when ${describeUserAlert(alert)}.${liveText}${triggerText}`,
    read: Boolean(alert.read),
    createdAt: relativeTime(alert.triggeredAt || alert.createdAt),
    category: alert.subjectType === 'stock' ? 'Custom Price Alert' : 'Custom Risk Alert',
    relatedEntitySymbol: alert.subjectType === 'stock' ? alert.subject : undefined,
    targetType: alert.subjectType === 'stock' ? 'company' : undefined,
    status: alert.triggered ? 'triggered' : 'watching',
    currentValue: live,
    threshold: alert.threshold
  };
}

function capitalLossAlerts(userRiskTolerance: number): AlertItem[] {
  const map = readMap();
  return getHoldings()
    .filter((h) => Number(h.riskScore) > userRiskTolerance)
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, MAX_CAPITAL_LOSS)
    .map((h) => {
      const id = `alt-clw-${h.ticker.toUpperCase()}`;
      return {
        id,
        title: `CAPITAL LOSS WARNING: ${h.ticker} Exposure Risk Flagged`,
        severity: (h.riskScore >= 80 ? 'critical' : 'high') as RiskSeverity,
        message: `${h.companyName || h.name || h.ticker} ($${h.ticker}) composite risk signal has degraded. Threat score (${h.riskScore}/100) exceeds your configured risk tolerance threshold (${userRiskTolerance}/100). Elevated probability of position drawdown.`,
        read: Boolean(map[id]),
        createdAt: 'Live',
        category: 'Capital Loss Warning',
        relatedEntitySymbol: h.ticker.toUpperCase(),
        targetType: 'portfolio' as const,
        status: 'triggered' as const,
        currentValue: h.riskScore,
        threshold: userRiskTolerance
      };
    });
}

function platformAlerts(): AlertItem[] {
  const map = readMap();
  return INITIAL_ALERTS.map((a) => ({
    ...a,
    read: map[a.id] ?? a.read
  }));
}

export function buildAlertFeed(userRiskTolerance: number): AlertItem[] {
  const custom = readAlerts().map(toAlertItem);
  const triggered = custom.filter((a) => a.status === 'triggered');
  const watching = custom.filter((a) => a.status !== 'triggered');
  return [...triggered, ...capitalLossAlerts(userRiskTolerance), ...watching, ...platformAlerts()];
}

export function markAlertRead(id: string, read = true): void {
  if (isUserAlertId(id)) {
    persist(readAlerts().map((a) => (a.id === id ? { ...a, read } : a)));
    return;
  }
  persistReadMap({ ...readMap(), [id]: read });
}

export function toggleAlertRead(id: string): void {
  if (isUserAlertId(id)) {
    persist(readAlerts().map((a) => (a.id === id ? { ...a, read: !a.read } : a)));
    return;
  }
  const map = readMap();
  persistReadMap({ ...map, [id]: !map[id] });
}

export function markAllAlertsRead(userRiskTolerance: number): void {
  persist(
    readAlerts().map((a) => ({ ...a, read: true })),
    false
  );
  const map = { ...readMap() };
  for (const a of buildAlertFeed(userRiskTolerance)) map[a.id] = true;
  persistReadMap(map);
}

export function evaluateUserAlerts(live: LiveAlertValues): string[] {
  const alerts = readAlerts();
  const triggeredIds: string[] = [];
  let changed = false;

  const next = alerts.map((alert) => {
    const value =
      alert.subjectType === 'stock'
        ? live.quotes[alert.subject.toUpperCase()]
        : matchRiskScore(live.riskScores, alert.subject);

    if (!Number.isFinite(value)) return alert;

    let updated = alert;
    if (alert.lastValue !== value) {
      updated = { ...updated, lastValue: value };
      changed = true;
    }

    if (!alert.triggered && conditionMet(alert, value as number)) {
      updated = {
        ...updated,
        lastValue: value,
        triggered: true,
        triggeredAt: new Date().toISOString(),
        read: false
      };
      triggeredIds.push(alert.id);
      changed = true;
    }

    return updated;
  });

  if (changed) persist(next);
  return triggeredIds;
}
