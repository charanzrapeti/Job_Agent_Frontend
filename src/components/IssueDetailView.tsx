import { useEffect, useState } from 'react';
import { App, Button, Input, Popconfirm } from 'antd';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import { LIMITS } from '../firebase/validators';
import type { IssueRecord } from '../types';
import { formatSerial, formatTimestamp, IssueStatusText } from './StatusIndicator';

const { TextArea } = Input;

interface IssueDetailViewProps {
  issue: IssueRecord;
  mode: 'user' | 'agent';
  hasRelatedJob: boolean;
  onBack: () => void;
  onOpenRelatedJob?: () => void;
  onReply?: (id: string, reply: string) => Promise<boolean>;
  onSetStatus?: (id: string, status: 'open' | 'resolved') => Promise<boolean>;
  onDelete?: (id: string) => Promise<boolean>;
}

export function IssueDetailView({
  issue,
  mode,
  hasRelatedJob,
  onBack,
  onOpenRelatedJob,
  onReply,
  onSetStatus,
  onDelete,
}: IssueDetailViewProps) {
  const { message } = App.useApp();
  const [replyDraft, setReplyDraft] = useState(issue.userReply);
  const [submitting, setSubmitting] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setReplyDraft(issue.userReply);
  }, [issue.id, issue.userReply]);

  const handleForward = async () => {
    if (!onReply) return;
    const trimmed = replyDraft.trim();
    if (!trimmed) {
      message.warning('Enter your input before forwarding to the agent.');
      return;
    }
    setSubmitting(true);
    try {
      const ok = await onReply(issue.id, trimmed);
      if (ok) {
        message.success('Reply forwarded to the Agent in real time');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (nextStatus: 'open' | 'resolved') => {
    if (!onSetStatus) return;
    setUpdatingStatus(true);
    try {
      const ok = await onSetStatus(issue.id, nextStatus);
      if (ok) {
        message.success(
          nextStatus === 'resolved' ? 'Issue marked as resolved' : 'Issue reopened',
        );
      }
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleDelete = async () => {
    if (!onDelete) return;
    setDeleting(true);
    try {
      const ok = await onDelete(issue.id);
      if (ok) {
        message.success('Issue deleted from Firestore');
        onBack();
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-60px)] bg-white flex flex-col">
      <div className="sticky top-[60px] z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-10 h-14 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap py-2"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Back to Issues</span>
        </button>

        <div className="flex items-center gap-4 shrink-0">
          <span className="font-mono-num text-xs text-slate-500 whitespace-nowrap">
            Issue #{formatSerial(issue.serialNumber)}
          </span>
          <IssueStatusText status={issue.status} />
        </div>
      </div>

      <article className="flex-1 w-full max-w-[820px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-8">
        <section className="space-y-2 pb-6 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono-num text-xs text-slate-500">
            <span className="font-medium text-red-600">
              Issue #{formatSerial(issue.serialNumber)}
            </span>
            <span aria-hidden="true">·</span>
            <span>Job ID #{formatSerial(issue.jobSerialNumber)}</span>
            <span aria-hidden="true">·</span>
            <span>Reported {formatTimestamp(issue.createdAt)}</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 m-0 leading-tight">
            {issue.jobTitle}
          </h1>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-slate-500">{issue.company || 'Independent Opportunity'}</span>
            {hasRelatedJob && onOpenRelatedJob && (
              <button
                type="button"
                onClick={onOpenRelatedJob}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer whitespace-nowrap"
              >
                <span>Open Related Job</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            )}
          </div>
        </section>

        <section className="bg-red-50/45 border border-red-200/80 rounded-lg p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold m-0">Issue Reported by Agent</h2>
          </div>
          <p className="text-[15px] leading-relaxed text-slate-800 m-0 whitespace-pre-line">
            {issue.message}
          </p>
        </section>

        {mode === 'user' ? (
          <section className="space-y-3 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="issue-reply-textarea"
                className="font-display text-base font-semibold text-slate-900"
              >
                Your Input
              </label>
              {issue.repliedAt && (
                <span className="font-mono-num text-xs text-slate-500">
                  Forwarded {formatTimestamp(issue.repliedAt)}
                </span>
              )}
            </div>
            <p className="text-sm text-slate-500 m-0">
              Provide the information or decision requested by the agent, then forward it back so
              the application can continue.
            </p>
            <TextArea
              id="issue-reply-textarea"
              value={replyDraft}
              maxLength={LIMITS.maxIssueReply}
              onChange={(e) => setReplyDraft(e.target.value)}
              placeholder="Write your response or instructions for the agent..."
              rows={5}
              style={{ fontSize: 15, lineHeight: 1.6 }}
            />
            <div className="pt-3 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                {issue.status === 'resolved'
                  ? `Resolved ${formatTimestamp(issue.resolvedAt)}`
                  : 'Syncs immediately to the Agent Issues tab'}
              </span>
              <Button
                type="primary"
                size="large"
                loading={submitting}
                icon={<Send className="h-4 w-4" aria-hidden="true" />}
                onClick={() => void handleForward()}
                className="h-11 px-6 whitespace-nowrap"
              >
                {issue.userReply ? 'Update Reply' : 'Forward to Agent'}
              </Button>
            </div>
          </section>
        ) : (
          <section className="space-y-4">
            <div
              className={`rounded-lg p-5 border space-y-2 ${
                issue.userReply
                  ? 'bg-indigo-50/40 border-indigo-200/80'
                  : 'bg-[#F8FAFC] border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-slate-900 m-0">
                  User Reply
                </h2>
                {issue.repliedAt && (
                  <span className="font-mono-num text-xs text-slate-500">
                    Received {formatTimestamp(issue.repliedAt)}
                  </span>
                )}
              </div>
              {issue.userReply ? (
                <p className="text-[15px] leading-relaxed text-slate-800 m-0 whitespace-pre-line">
                  {issue.userReply}
                </p>
              ) : (
                <p className="text-sm text-slate-500 m-0">
                  Waiting for the user to submit their input from the web or Android app.
                </p>
              )}
            </div>

            <div className="pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <Popconfirm
                title="Delete this issue?"
                description="Removes the issue from Firestore for both Agent and User."
                okText="Delete"
                okButtonProps={{ danger: true, loading: deleting }}
                onConfirm={() => void handleDelete()}
              >
                <Button
                  danger
                  type="text"
                  loading={deleting}
                  icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                  className="h-10 px-3"
                >
                  Delete Issue
                </Button>
              </Popconfirm>

              {issue.status === 'resolved' ? (
                <Button
                  size="large"
                  loading={updatingStatus}
                  icon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => void handleStatusChange('open')}
                  className="h-10 px-5"
                >
                  Reopen Issue
                </Button>
              ) : (
                <Button
                  type="primary"
                  size="large"
                  loading={updatingStatus}
                  icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => void handleStatusChange('resolved')}
                  className="h-10 px-6"
                >
                  Mark Resolved
                </Button>
              )}
            </div>
          </section>
        )}
      </article>
    </div>
  );
}
