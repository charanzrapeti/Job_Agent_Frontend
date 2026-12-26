import {
  CheckCircle2,
  Clock3,
  Loader2,
  MailCheck,
  CalendarCheck2,
  XCircle,
  Hourglass,
} from 'lucide-react';
import type { QueueStatus, UpdateStatus } from '../types';

export function formatSerial(serial: number): string {
  return String(serial).padStart(2, '0');
}

export function formatTimestamp(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatShortDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatPostedDateTime(raw: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    const formatted = formatTimestamp(trimmed);
    return formatted === '—' ? trimmed : formatted;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const formatted = formatShortDate(trimmed);
    return formatted === '—' ? trimmed : formatted;
  }
  return trimmed;
}

export function formatPostedLabel(raw: string | null): string {
  const value = formatPostedDateTime(raw);
  if (!value) return '';
  return /^posted\b/i.test(value) ? value : `Posted ${value}`;
}

const QUEUE_META: Record<
  QueueStatus,
  { label: string; colorClass: string; Icon: typeof Clock3; hint: string }
> = {
  pending: {
    label: 'Pending',
    colorClass: 'text-amber-700',
    Icon: Clock3,
    hint: 'Approved and waiting for the agent to start',
  },
  working: {
    label: 'Working',
    colorClass: 'text-indigo-700',
    Icon: Loader2,
    hint: 'Agent is actively updating documents and applying',
  },
  done: {
    label: 'Done',
    colorClass: 'text-emerald-700',
    Icon: CheckCircle2,
    hint: 'Approved edits applied and application submitted',
  },
};

export function getQueueStatusLabel(status: QueueStatus): string {
  return QUEUE_META[status].label;
}

export function QueueStatusText({ status }: { status: QueueStatus }) {
  const { label, colorClass, Icon } = QUEUE_META[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap ${colorClass}`}>
      <Icon className={`h-4 w-4 shrink-0 ${status === 'working' ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

const UPDATE_META: Record<
  UpdateStatus,
  { label: string; colorClass: string; Icon: typeof Hourglass }
> = {
  waiting: {
    label: 'Waiting',
    colorClass: 'text-slate-500',
    Icon: Hourglass,
  },
  update: {
    label: 'New Update',
    colorClass: 'text-indigo-700',
    Icon: MailCheck,
  },
  interview: {
    label: 'Interview',
    colorClass: 'text-emerald-700',
    Icon: CalendarCheck2,
  },
  rejected: {
    label: 'Rejected',
    colorClass: 'text-red-700',
    Icon: XCircle,
  },
};

export function getUpdateStatusLabel(status: UpdateStatus): string {
  return UPDATE_META[status].label;
}

export function UpdateStatusText({ status }: { status: UpdateStatus }) {
  const { label, colorClass, Icon } = UPDATE_META[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap ${colorClass}`}>
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
