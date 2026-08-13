import { useState, useEffect, useCallback, useRef } from 'react';
import { AlertItem } from '../types';
import {
  USER_ALERTS_UPDATED_EVENT,
  buildAlertFeed,
  evaluateUserAlerts,
  getAlertPreferences,
  getUserAlerts,
  markAlertRead,
  markAllAlertsRead,
  removeUserAlert,
  toggleAlertRead
} from './alertsService';
import { PORTFOLIO_UPDATED_EVENT } from './portfolioService';
import { fetchMultipleStockQuotes } from './stockService';

const POLL_MS = 20_000;

async function fetchRiskScores(): Promise<Record<string, number>> {
  try {
    const res = await fetch('/api/countries/risk', { cache: 'no-store' });
    if (!res.ok) return {};
    const data = await res.json();
    const rows: any[] = Array.isArray(data) ? data : data.countries || [];
    const scores: Record<string, number> = {};
    for (const row of rows) {
      const name = String(row.name || row.country || '').trim();
      const score = Number(row.riskScore ?? row.score);
      if (name && Number.isFinite(score)) scores[name.toLowerCase()] = score;
    }
    return scores;
  } catch {
    return {};
  }
}

/**
 * App-level alert feed: platform alerts, capital-loss warnings from holdings,
 * and user watches evaluated against live prices / risk scores.
 */
export function useAlerts(userRiskTolerance: number) {
  const [alerts, setAlerts] = useState<AlertItem[]>(() => buildAlertFeed(userRiskTolerance));
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const mounted = useRef(true);

  const rebuild = useCallback(() => {
    setAlerts(buildAlertFeed(userRiskTolerance));
  }, [userRiskTolerance]);

  useEffect(() => {
    mounted.current = true;
    rebuild();
    window.addEventListener(USER_ALERTS_UPDATED_EVENT, rebuild);
    window.addEventListener(PORTFOLIO_UPDATED_EVENT, rebuild);
    return () => {
      mounted.current = false;
      window.removeEventListener(USER_ALERTS_UPDATED_EVENT, rebuild);
      window.removeEventListener(PORTFOLIO_UPDATED_EVENT, rebuild);
    };
  }, [rebuild]);

  const pollLive = useCallback(async () => {
    const watches = getUserAlerts();
    const tickers = [...new Set(watches.filter((a) => a.subjectType === 'stock').map((a) => a.subject))];
    const needsRisk = watches.some((a) => a.subjectType === 'risk-index');

    if (tickers.length === 0 && !needsRisk) {
      if (mounted.current) setLastChecked(new Date().toISOString());
      return;
    }

    if (mounted.current) setChecking(true);
    try {
      const quotes = tickers.length > 0 ? await fetchMultipleStockQuotes(tickers) : {};
      const riskScores = needsRisk ? await fetchRiskScores() : {};

      const prices: Record<string, number> = {};
      for (const [sym, quote] of Object.entries(quotes)) {
        const price = Number(quote?.price);
        if (Number.isFinite(price) && price > 0) prices[sym.toUpperCase()] = price;
      }

      evaluateUserAlerts({ quotes: prices, riskScores });
    } catch {
      /* keep last known feed */
    } finally {
      if (mounted.current) {
        setLastChecked(new Date().toISOString());
        setChecking(false);
        rebuild();
      }
    }
  }, [rebuild]);

  useEffect(() => {
    pollLive();
    const timer = setInterval(pollLive, POLL_MS);
    return () => clearInterval(timer);
  }, [pollLive]);

  const prefs = getAlertPreferences();
  const unreadSource = prefs.criticalOnlyAlerts
    ? alerts.filter((a) => !a.read && a.severity === 'critical')
    : alerts.filter((a) => !a.read);
  const unreadCount = unreadSource.length;

  return {
    alerts,
    unreadCount,
    lastChecked,
    checking,
    markRead: (id: string) => markAlertRead(id, true),
    toggleRead: (id: string) => toggleAlertRead(id),
    markAllRead: () => markAllAlertsRead(userRiskTolerance),
    deleteAlert: (id: string) => removeUserAlert(id),
    refresh: pollLive
  };
}
