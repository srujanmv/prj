import React, { useMemo, useState } from 'react';
import {
  ShieldAlert,
  CheckCircle2,
  Bell,
  Clock,
  Check,
  Sliders,
  AlertTriangle,
  Trash2,
  Plus,
  RefreshCw,
  X,
  Radio
} from 'lucide-react';
import { AlertItem } from '../../types';
import { SeverityBadge } from '../common/SeverityBadge';
import {
  AlertConditionType,
  createUserAlert,
  isUserAlertId
} from '../../lib/alertsService';
import { fetchStockQuote } from '../../lib/stockService';

interface AlertsPageProps {
  onNavigate: (path: string) => void;
  userRiskTolerance?: number;
  alerts: AlertItem[];
  lastChecked?: string | null;
  checking?: boolean;
  onToggleRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDelete: (id: string) => void;
  onRefresh?: () => void;
}

const FILTERS = [
  { id: 'all', label: 'All Notifications' },
  { id: 'unread', label: 'Unread Only' },
  { id: 'triggered', label: 'Triggered' },
  { id: 'critical', label: 'Critical Severity' },
  { id: 'high', label: 'High Severity' },
  { id: 'custom', label: 'My Alerts' }
] as const;

function formatChecked(iso: string | null | undefined): string {
  if (!iso) return 'Waiting for first live check';
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return 'Waiting for first live check';
  const seconds = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (seconds < 5) return 'Checked just now';
  if (seconds < 60) return `Checked ${seconds}s ago`;
  return `Checked ${Math.floor(seconds / 60)}m ago`;
}

function openRelated(alt: AlertItem, onNavigate: (path: string) => void) {
  if (alt.targetType === 'event' && alt.targetId) {
    onNavigate(`/events?id=${alt.targetId}`);
    return;
  }
  if (alt.targetType === 'portfolio') {
    const q = alt.relatedEntitySymbol ? `?review=${encodeURIComponent(alt.relatedEntitySymbol)}` : '';
    onNavigate(`/portfolio${q}`);
    return;
  }
  if (alt.relatedEntitySymbol) {
    onNavigate(`/companies?symbol=${alt.relatedEntitySymbol}`);
  }
}

export const AlertsPage: React.FC<AlertsPageProps> = ({
  onNavigate,
  userRiskTolerance = 55,
  alerts,
  lastChecked,
  checking = false,
  onToggleRead,
  onMarkAllRead,
  onDelete,
  onRefresh
}) => {
  const [filterSeverity, setFilterSeverity] = useState<string>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [subjectType, setSubjectType] = useState<'stock' | 'risk-index'>('stock');
  const [subject, setSubject] = useState('');
  const [direction, setDirection] = useState<'below' | 'above'>('below');
  const [threshold, setThreshold] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const customAlertCount = alerts.filter((a) => isUserAlertId(a.id)).length;
  const triggeredCount = alerts.filter((a) => a.status === 'triggered' || a.category === 'Capital Loss Warning').length;
  const unreadCount = alerts.filter((a) => !a.read).length;

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (filterSeverity === 'unread') return !a.read;
      if (filterSeverity === 'triggered') return a.status === 'triggered' || a.category === 'Capital Loss Warning';
      if (filterSeverity === 'critical') return a.severity === 'critical';
      if (filterSeverity === 'high') return a.severity === 'high';
      if (filterSeverity === 'custom') return isUserAlertId(a.id);
      return true;
    });
  }, [alerts, filterSeverity]);

  const resetForm = () => {
    setSubject('');
    setThreshold('');
    setDirection('below');
    setFormError(null);
  };

  const submitAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const name = subject.trim();
    const level = Number(String(threshold).replace(/,/g, ''));
    if (!name) {
      setFormError(subjectType === 'stock' ? 'Enter a ticker, e.g. TSM.' : 'Enter a risk index, e.g. Taiwan Strait.');
      return;
    }
    if (!Number.isFinite(level) || level <= 0) {
      setFormError('Enter a threshold greater than 0.');
      return;
    }
    if (subjectType === 'stock' && !/^[A-Za-z][A-Za-z.\-]{0,5}$/.test(name)) {
      setFormError('Tickers should be 1–6 letters, e.g. NVDA or BRK.B.');
      return;
    }

    const condition: AlertConditionType =
      subjectType === 'stock'
        ? direction === 'below'
          ? 'price_below'
          : 'price_above'
        : direction === 'below'
          ? 'risk_below'
          : 'risk_above';

    setSaving(true);
    let referenceValue: number | undefined;
    try {
      if (subjectType === 'stock') {
        const quote = await fetchStockQuote(name.toUpperCase());
        const price = Number(quote?.price);
        if (Number.isFinite(price) && price > 0) referenceValue = price;
      }
      createUserAlert({
        subject: name,
        subjectType,
        condition,
        threshold: level,
        referenceValue
      });
      resetForm();
      setShowCreate(false);
      setFilterSeverity('custom');
      onRefresh?.();
    } catch {
      setFormError('Could not save that alert. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-rose-600 dark:text-red-400 font-bold uppercase tracking-wider">
            <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-red-500 animate-pulse" />
            High-Frequency Risk & Signal Notification Hub
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-1">Alerts Center</h1>
          <p className="text-slate-500 dark:text-slate-400 text-xs mt-0.5">
            Live capital-loss warnings and price / risk watches (calibrated to {userRiskTolerance}/100 threshold)
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-[#0F1420] border border-slate-200 dark:border-[#232A3D]">
              <Radio className={`w-3 h-3 ${checking ? 'text-emerald-500 animate-pulse' : 'text-slate-400'}`} />
              {checking ? 'Checking live feed…' : formatChecked(lastChecked)}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-[#0F1420] border border-slate-200 dark:border-[#232A3D]">
              {unreadCount} unread
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-[#0F1420] border border-slate-200 dark:border-[#232A3D]">
              {customAlertCount} my watch{customAlertCount === 1 ? '' : 'es'}
            </span>
            {triggeredCount > 0 && (
              <span className="px-2 py-0.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300">
                {triggeredCount} triggered
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onRefresh && (
            <button
              onClick={onRefresh}
              className="px-3 py-2 rounded-xl bg-white dark:bg-[#0F1420] border border-slate-200 dark:border-[#232A3D] hover:border-slate-400 text-slate-800 dark:text-slate-200 text-xs font-bold transition-all flex items-center gap-2 shadow-sm"
              title="Check live prices now"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
          <button
            onClick={() => {
              setShowCreate((v) => !v);
              setFormError(null);
            }}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-xs font-bold transition-all flex items-center gap-2 shadow-sm"
          >
            {showCreate ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {showCreate ? 'Close' : 'New Alert'}
          </button>
          <button
            onClick={onMarkAllRead}
            className="px-4 py-2 rounded-xl bg-white dark:bg-[#0F1420] border border-slate-200 dark:border-[#232A3D] hover:border-slate-400 text-slate-800 dark:text-slate-200 text-xs font-bold transition-all flex items-center gap-2 shadow-sm"
          >
            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Mark All As Read
          </button>
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={submitAlert}
          className="p-5 rounded-2xl border border-slate-200 dark:border-[#232A3D] bg-white dark:bg-[#0F1420] shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">Create a live watch</h2>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Same as telling the AI Assistant “Alert me if TSM drops below $150” — the watch is stored here and checked against the live feed.
          </p>

          <div className="flex gap-2">
            {(['stock', 'risk-index'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setSubjectType(kind)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  subjectType === kind
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-[#161B2C] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#232A3D]'
                }`}
              >
                {kind === 'stock' ? 'Stock price' : 'Risk index'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 space-y-1">
              <span>{subjectType === 'stock' ? 'Ticker' : 'Index name'}</span>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={subjectType === 'stock' ? 'TSM' : 'Taiwan Strait'}
                className="w-full bg-slate-50 dark:bg-[#161B2C] border border-slate-200 dark:border-[#232A3D] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 space-y-1">
              <span>When it</span>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'below' | 'above')}
                className="w-full bg-slate-50 dark:bg-[#161B2C] border border-slate-200 dark:border-[#232A3D] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="below">Drops below</option>
                <option value="above">Rises above</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 space-y-1">
              <span>{subjectType === 'stock' ? 'Price ($)' : 'Score (%)'}</span>
              <input
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                placeholder={subjectType === 'stock' ? '150' : '70'}
                inputMode="decimal"
                className="w-full bg-slate-50 dark:bg-[#161B2C] border border-slate-200 dark:border-[#232A3D] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>

          {formError && (
            <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" /> {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold"
          >
            {saving ? 'Saving…' : 'Save alert'}
          </button>
        </form>
      )}

      <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
        {FILTERS.map((pill) => (
          <button
            key={pill.id}
            onClick={() => setFilterSeverity(pill.id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
              filterSeverity === pill.id
                ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-md'
                : 'bg-white dark:bg-[#0F1420] text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-[#232A3D] hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {pill.id === 'custom' && customAlertCount ? `${pill.label} (${customAlertCount})` : pill.label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filteredAlerts.map((alt) => {
          const triggered = alt.status === 'triggered' || alt.category === 'Capital Loss Warning';
          const actionLabel =
            alt.targetType === 'event'
              ? 'Open Event →'
              : alt.targetType === 'portfolio'
                ? 'Review Position →'
                : alt.relatedEntitySymbol
                  ? 'Review Position →'
                  : null;
          const isPriceWatch = alt.category === 'Custom Price Alert';

          return (
            <div
              key={alt.id}
              className={`p-5 rounded-2xl border transition-all space-y-2 relative shadow-sm ${
                alt.category === 'Capital Loss Warning' || triggered
                  ? 'bg-rose-50/80 dark:bg-rose-500/10 border-rose-300 dark:border-rose-500/40 text-rose-950 dark:text-rose-100'
                  : alt.read
                    ? 'bg-white dark:bg-[#0F1420] border-slate-200 dark:border-[#232A3D] opacity-80'
                    : 'bg-slate-50 dark:bg-[#161B2C] border-slate-300 dark:border-red-500/40 shadow-md'
              }`}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <SeverityBadge severity={alt.severity} size="sm" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{alt.title}</h3>
                  {triggered && (
                    <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                      <AlertTriangle className="w-3 h-3" /> Live
                    </span>
                  )}
                  {!alt.read && <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping shrink-0" />}
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-mono shrink-0">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {alt.createdAt}
                  </span>
                  <button
                    onClick={() => onToggleRead(alt.id)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    title={alt.read ? 'Mark unread' : 'Mark read'}
                  >
                    <CheckCircle2 className={`w-4 h-4 ${alt.read ? 'text-emerald-600 dark:text-emerald-400' : ''}`} />
                  </button>
                  {isUserAlertId(alt.id) && (
                    <button
                      onClick={() => onDelete(alt.id)}
                      className="text-slate-400 hover:text-rose-500"
                      title="Delete this alert"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed font-sans pl-1">
                {alt.message}
              </p>

              {(alt.relatedEntitySymbol || alt.currentValue !== undefined || actionLabel) && (
                <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-200/60 dark:border-[#232A3D]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {alt.relatedEntitySymbol && (
                      <span className="text-[10px] font-mono font-bold bg-white dark:bg-[#0A0E17] text-blue-600 dark:text-blue-400 border border-slate-200 dark:border-[#232A3D] px-2 py-0.5 rounded">
                        Related Symbol: ${alt.relatedEntitySymbol}
                      </span>
                    )}
                    {alt.currentValue !== undefined && (
                      <span className="text-[10px] font-mono font-bold bg-white dark:bg-[#0A0E17] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#232A3D] px-2 py-0.5 rounded">
                        Now:{' '}
                        {isPriceWatch ? `$${Number(alt.currentValue).toFixed(2)}` : `${Math.round(Number(alt.currentValue))}/100`}
                        {alt.threshold !== undefined
                          ? ` · limit ${isPriceWatch ? `$${alt.threshold}` : alt.threshold}`
                          : ''}
                      </span>
                    )}
                  </div>
                  {actionLabel && (
                    <button
                      onClick={() => openRelated(alt, onNavigate)}
                      className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 transition-colors flex items-center gap-1"
                    >
                      <Sliders className="w-3.5 h-3.5" /> {actionLabel}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {filteredAlerts.length === 0 && (
          <div className="p-12 text-center rounded-2xl border border-dashed border-slate-300 dark:border-[#232A3D] bg-white dark:bg-[#0F1420]">
            <Bell className="w-8 h-8 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">No alerts in this view</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {filterSeverity === 'custom'
                ? 'Create a watch above, or ask the AI Assistant: “Alert me if TSM drops below $150”.'
                : 'Try another filter, or create a new price / risk watch.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
