import React from 'react';
import { CheckCircle2, Clock, AlertTriangle, XCircle, Wrench } from 'lucide-react';
import type { BuildStatus } from '../lib/types';

export const BuildStatusText: React.FC<{ status: BuildStatus | null | undefined }> = ({ status }) => {
  if (!status) {
    return <span className="text-xs text-slate-500 dark:text-slate-400">No builds yet</span>;
  }

  const map: Record<BuildStatus, { label: string; color: string; Icon: React.FC<{ className?: string }> }> = {
    completed: { label: 'Signed APK Ready', color: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    awaiting_worker: { label: 'Worker Required (No APK)', color: 'text-amber-700 dark:text-amber-400', Icon: Wrench },
    pending: { label: 'Pending', color: 'text-slate-600 dark:text-slate-400', Icon: Clock },
    queued: { label: 'Queued', color: 'text-slate-600 dark:text-slate-400', Icon: Clock },
    initializing: { label: 'Initializing', color: 'text-cyan-700 dark:text-cyan-400', Icon: Clock },
    building: { label: 'Building APK', color: 'text-cyan-700 dark:text-cyan-400', Icon: Wrench },
    signing: { label: 'Signing APK', color: 'text-cyan-700 dark:text-cyan-400', Icon: Wrench },
    validating: { label: 'Validating APK', color: 'text-cyan-700 dark:text-cyan-400', Icon: Wrench },
    failed: { label: 'Build Failed', color: 'text-red-700 dark:text-red-400', Icon: XCircle },
    cancelled: { label: 'Cancelled', color: 'text-slate-500 dark:text-slate-400', Icon: AlertTriangle },
  };

  const entry = map[status];
  const Icon = entry.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${entry.color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{entry.label}</span>
    </span>
  );
};
