import {
  AlertCircle,
  Ban,
  Bot,
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  Eye,
  FileSearch,
  Hourglass,
  Loader2,
  MailCheck,
  MessageSquareWarning,
  User as UserIcon,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  IssueRaiser,
  IssueStatus,
  JobStatus,
  QueueStatus,
  UpdateStatus,
  WorkflowTab,
} from '../types';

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
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(trimmed);
  if (isoMatch) {
    const [, yyyy, mm, dd] = isoMatch;
    return `${dd}/${mm}/${yyyy.slice(2)}`;
  }
  const date = new Date(trimmed);
  if (!Number.isNaN(date.getTime())) {
    const dd = String(date.getDate()).padStart(2, '0');
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const yy = String(date.getFullYear()).slice(2);
    return `${dd}/${mm}/${yy}`;
  }
  return '';
}

export function formatPostedLabel(raw: string | null): string {
  const value = formatPostedDateTime(raw);
  if (!value) return '';
  return `Posted ${value}`;
}

export const JOB_TAB_LABELS: Record<WorkflowTab, string> = {
  filtered: 'Filtered',
  queue: 'Approved / Queue',
  issues: 'Issues',
  completed: 'Completed',
};

export function getJobTabForStatus(status: JobStatus): WorkflowTab | null {
  switch (status) {
    case 'FILTERED':
      return 'filtered';
    case 'QUEUED':
    case 'PROCESSING':
    case 'RESOLVED':
      return 'queue';
    case 'CHANGES_REQUESTED':
    case 'ISSUE':
    case 'PENDING':
    case 'WORKING':
      return 'issues';
    case 'COMPLETED':
      return 'completed';
    case 'REJECTED':
    case 'ABORTED':
      return null;
  }
}

export const JOB_STATUS_META: Record<
  JobStatus,
  {
    label: string;
    subtitle: string;
    textClass: string;
    boxClass: string;
    Icon: typeof Clock3;
    spin?: boolean;
  }
> = {
  FILTERED: {
    label: 'FILTERED',
    subtitle: 'Awaiting user decision',
    textClass: 'text-slate-700',
    boxClass: 'bg-slate-100 border-slate-300 text-slate-800',
    Icon: FileSearch,
  },
  QUEUED: {
    label: 'QUEUED',
    subtitle: 'Waiting in queue for agent',
    textClass: 'text-indigo-700',
    boxClass: 'bg-indigo-50 border-indigo-300 text-indigo-800',
    Icon: Clock3,
  },
  PROCESSING: {
    label: 'PROCESSING',
    subtitle: 'Agent applying for job',
    textClass: 'text-blue-700',
    boxClass: 'bg-blue-50 border-blue-300 text-blue-800',
    Icon: Loader2,
    spin: true,
  },
  CHANGES_REQUESTED: {
    label: 'CHANGES_REQUESTED',
    subtitle: 'User requested changes',
    textClass: 'text-emerald-700',
    boxClass: 'bg-emerald-50 border-emerald-300 text-emerald-800',
    Icon: MessageSquareWarning,
  },
  ISSUE: {
    label: 'ISSUE',
    subtitle: 'Agent raised an issue',
    textClass: 'text-orange-700',
    boxClass: 'bg-orange-50 border-orange-300 text-orange-800',
    Icon: AlertCircle,
  },
  PENDING: {
    label: 'PENDING',
    subtitle: 'Waiting in issue thread',
    textClass: 'text-amber-700',
    boxClass: 'bg-amber-50 border-amber-300 text-amber-800',
    Icon: Hourglass,
  },
  WORKING: {
    label: 'WORKING',
    subtitle: 'Agent working on issue',
    textClass: 'text-violet-700',
    boxClass: 'bg-violet-50 border-violet-300 text-violet-800',
    Icon: Wrench,
  },
  RESOLVED: {
    label: 'RESOLVED',
    subtitle: 'Moved to Queue as QUEUED',
    textClass: 'text-emerald-700',
    boxClass: 'bg-emerald-50 border-emerald-300 text-emerald-800',
    Icon: CheckCircle2,
  },
  COMPLETED: {
    label: 'COMPLETED',
    subtitle: 'Application completed & submitted',
    textClass: 'text-emerald-700',
    boxClass: 'bg-emerald-50 border-emerald-300 text-emerald-800',
    Icon: CheckCircle2,
  },
  REJECTED: {
    label: 'REJECTED',
    subtitle: 'Rejected by user (end state)',
    textClass: 'text-red-700',
    boxClass: 'bg-red-50 border-red-300 text-red-800',
    Icon: XCircle,
  },
  ABORTED: {
    label: 'ABORTED',
    subtitle: 'Issue aborted (end state)',
    textClass: 'text-rose-700',
    boxClass: 'bg-rose-50 border-rose-300 text-rose-800',
    Icon: Ban,
  },
};

export function getJobStatusLabel(status: JobStatus): string {
  return JOB_STATUS_META[status].label;
}

export function JobStatusText({
  status,
  boxed = false,
}: {
  status: JobStatus;
  boxed?: boolean;
}) {
  const { label, textClass, boxClass, Icon, spin } = JOB_STATUS_META[status];
  if (boxed) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-mono-num text-xs font-semibold whitespace-nowrap ${boxClass}`}
      >
        <Icon className={`h-3.5 w-3.5 shrink-0 ${spin ? 'animate-spin' : ''}`} aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono-num text-xs font-semibold whitespace-nowrap ${textClass}`}
    >
      <Icon className={`h-3.5 w-3.5 shrink-0 ${spin ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function IssueRaiserBadge({ issueType }: { issueType: IssueRaiser }) {
  if (issueType === 'user') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold whitespace-nowrap">
        <UserIcon className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
        <span>User Issue · Raised by User</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-orange-300 bg-orange-50 text-orange-800 text-xs font-semibold whitespace-nowrap">
      <Bot className="h-3.5 w-3.5 shrink-0 text-orange-700" aria-hidden="true" />
      <span>Agent Issue · Raised by Agent</span>
    </span>
  );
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
    label: 'Confirmed',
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

const COMPLETED_STATUS_META: Record<
  UpdateStatus,
  {
    label: string;
    textClass: string;
    boxClass: string;
    Icon: typeof CheckCircle2;
  }
> = {
  waiting: {
    label: 'COMPLETED',
    textClass: 'text-emerald-700',
    boxClass: 'bg-emerald-50 border-emerald-300 text-emerald-800',
    Icon: CheckCircle2,
  },
  update: {
    label: 'CONFIRMED',
    textClass: 'text-indigo-700',
    boxClass: 'bg-indigo-50 border-indigo-300 text-indigo-800',
    Icon: MailCheck,
  },
  interview: {
    label: 'INTERVIEW',
    textClass: 'text-emerald-700',
    boxClass: 'bg-emerald-50 border-emerald-300 text-emerald-800',
    Icon: CalendarCheck2,
  },
  rejected: {
    label: 'REJECTED',
    textClass: 'text-red-700',
    boxClass: 'bg-red-50 border-red-300 text-red-800',
    Icon: XCircle,
  },
};

export function CompletedJobStatusText({
  updateStatus,
  boxed = false,
}: {
  updateStatus: UpdateStatus;
  boxed?: boolean;
}) {
  const { label, textClass, boxClass, Icon } = COMPLETED_STATUS_META[updateStatus];
  if (boxed) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-mono-num text-xs font-semibold whitespace-nowrap ${boxClass}`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono-num text-xs font-semibold whitespace-nowrap ${textClass}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

const ISSUE_META: Record<
  IssueStatus,
  { label: string; colorClass: string; Icon: typeof AlertCircle }
> = {
  waiting_for_user: {
    label: 'Pending',
    colorClass: 'text-red-600',
    Icon: AlertCircle,
  },
  working: {
    label: 'Working on issue',
    colorClass: 'text-indigo-700',
    Icon: Loader2,
  },
  marked_for_review: {
    label: 'Marked for Review',
    colorClass: 'text-amber-700',
    Icon: Eye,
  },
  resolved: {
    label: 'Resolved',
    colorClass: 'text-emerald-700',
    Icon: CheckCircle2,
  },
};

export function getIssueStatusLabel(status: IssueStatus): string {
  return ISSUE_META[status].label;
}

export function IssueStatusText({ status }: { status: IssueStatus }) {
  const { label, colorClass, Icon } = ISSUE_META[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap ${colorClass}`}>
      <Icon
        className={`h-4 w-4 shrink-0 ${status === 'working' ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span>{label}</span>
    </span>
  );
}
