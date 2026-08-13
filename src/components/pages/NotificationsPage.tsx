import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { AlertItem } from '../../types';
import { SeverityBadge } from '../common/SeverityBadge';

interface NotificationsPageProps {
  onNavigate: (path: string) => void;
  alerts?: AlertItem[];
  onMarkRead?: (id: string) => void;
}

export const NotificationsPage: React.FC<NotificationsPageProps> = ({
  onNavigate,
  alerts = [],
  onMarkRead
}) => {
  const [cleared, setCleared] = useState(false);
  const items = cleared ? [] : alerts;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto font-sans">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">Notifications Hub</h1>
          <p className="text-slate-500 dark:text-slate-400 text-xs mt-0.5">High-priority operational alerts and system activity</p>
        </div>

        <button
          onClick={() => setCleared(true)}
          className="px-4 py-2 rounded-xl bg-white dark:bg-[#0F1420] border border-slate-200 dark:border-[#232A3D] hover:border-red-500/50 text-slate-700 dark:text-slate-300 hover:text-red-400 text-xs font-bold transition-all flex items-center gap-2"
        >
          <Trash2 className="w-4 h-4" /> Clear All
        </button>
      </div>

      <div className="space-y-3">
        {items.map((n) => (
          <div
            key={n.id}
            onClick={() => {
              onMarkRead?.(n.id);
              onNavigate('/alerts');
            }}
            className="p-4 rounded-2xl bg-white dark:bg-[#0F1420] border border-slate-200 dark:border-[#232A3D] hover:border-slate-400 cursor-pointer transition-all flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3 min-w-0">
              <SeverityBadge severity={n.severity} size="sm" />
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">{n.title}</h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">{n.message}</p>
              </div>
            </div>

            <span className="text-[10px] text-slate-500 font-mono shrink-0">{n.createdAt}</span>
          </div>
        ))}

        {items.length === 0 && (
          <div className="p-12 text-center text-slate-500 text-xs bg-white dark:bg-[#0F1420] border border-slate-200 dark:border-[#232A3D] rounded-2xl">
            {cleared ? 'Notifications cleared.' : 'No notifications right now.'}
          </div>
        )}
      </div>
    </div>
  );
};
