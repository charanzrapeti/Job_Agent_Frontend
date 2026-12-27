import { useEffect, useRef, useState } from 'react';
import { App, Button, Input, Popconfirm, Radio, Select } from 'antd';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  ExternalLink,
  Eye,
  Send,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { LIMITS } from '../firebase/validators';
import type { IssueRecord, IssueSender, IssueStatus } from '../types';
import {
  formatSerial,
  formatTimestamp,
  getIssueStatusLabel,
  IssueStatusText,
} from './StatusIndicator';

const { TextArea } = Input;

interface IssueDetailViewProps {
  issue: IssueRecord;
  mode: IssueSender;
  hasRelatedJob: boolean;
  onBack: () => void;
  onOpenRelatedJob?: () => void;
  onSendMessage: (
    id: string,
    sender: IssueSender,
    body: string,
    nextStatus?: IssueStatus,
  ) => Promise<boolean>;
  onMarkSeen?: (id: string, viewer: IssueSender) => Promise<void>;
  onSetStatus?: (id: string, status: IssueStatus, actor?: IssueSender) => Promise<boolean>;
  onDelete?: (id: string) => Promise<boolean>;
}

const STATUS_OPTIONS: Array<{ value: IssueStatus; label: string }> = [
  { value: 'waiting_for_user', label: 'Pending' },
  { value: 'working', label: 'Working on issue' },
  { value: 'marked_for_review', label: 'Marked for Review' },
  { value: 'resolved', label: 'Resolved' },
];

function getDefaultReplyTargetStatus(issue: IssueRecord): IssueStatus {
  if (issue.status === 'resolved') return 'resolved';
  if (issue.source === 'job_feedback' || issue.status === 'working' || issue.status === 'marked_for_review') {
    return 'marked_for_review';
  }
  return 'waiting_for_user';
}

export function IssueDetailView({
  issue,
  mode,
  hasRelatedJob,
  onBack,
  onOpenRelatedJob,
  onSendMessage,
  onMarkSeen,
  onSetStatus,
  onDelete,
}: IssueDetailViewProps) {
  const { message } = App.useApp();
  const [draft, setDraft] = useState('');
  const [replyTargetStatus, setReplyTargetStatus] = useState<IssueStatus>(() =>
    getDefaultReplyTargetStatus(issue),
  );
  const [submitting, setSubmitting] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const timelineEndRef = useRef<HTMLDivElement | null>(null);
  const prevMsgCountRef = useRef<number>(issue.messages.length);

  // Clear unread indicator when opening or receiving new messages while viewing
  useEffect(() => {
    if (!onMarkSeen) return;
    const hasUnread = mode === 'agent' ? issue.hasUnreadForAgent : issue.hasUnreadForUser;
    if (hasUnread) {
      void onMarkSeen(issue.id, mode);
    }
  }, [issue.id, issue.hasUnreadForAgent, issue.hasUnreadForUser, mode, onMarkSeen]);

  // Reset composer draft only when switching to a different issue thread
  useEffect(() => {
    setDraft('');
    setReplyTargetStatus(getDefaultReplyTargetStatus(issue));
    prevMsgCountRef.current = issue.messages.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue.id]);

  // Scroll to newest message when a new entry arrives in the active thread
  useEffect(() => {
    if (issue.messages.length > prevMsgCountRef.current) {
      timelineEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
    prevMsgCountRef.current = issue.messages.length;
  }, [issue.messages.length]);

  const handleSend = async () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      message.warning('Write a message before sending.');
      return;
    }
    setSubmitting(true);
    try {
      const ok = await onSendMessage(
        issue.id,
        mode,
        trimmed,
        mode === 'agent' ? replyTargetStatus : undefined,
      );
      if (ok) {
        setDraft('');
        const reopens =
          mode === 'user' &&
          (issue.status === 'marked_for_review' || issue.status === 'resolved');
        message.success(
          mode === 'user'
            ? reopens
              ? 'Reply sent — moved back to Pending and Agent notified'
              : 'Reply sent — Agent notified and prioritized'
            : `Reply sent — status set to ${getIssueStatusLabel(replyTargetStatus)}`,
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (nextStatus: IssueStatus) => {
    if (!onSetStatus || nextStatus === issue.status) return;
    setUpdatingStatus(true);
    try {
      const ok = await onSetStatus(issue.id, nextStatus, mode);
      if (ok) {
        setReplyTargetStatus(nextStatus);
        message.success(`Issue marked as ${getIssueStatusLabel(nextStatus)}`);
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

  const isLimitReached = issue.messages.length >= LIMITS.maxIssueMessages;
  const messageCount = issue.messages.length;
  const userWillReopen =
    mode === 'user' && (issue.status === 'marked_for_review' || issue.status === 'resolved');
  const originLabel =
    issue.source === 'job_feedback'
      ? 'Job feedback'
      : issue.createdBy === 'user'
        ? 'Raised by User'
        : 'Raised by Agent';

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
          <span className="font-mono-num text-xs text-slate-500 whitespace-nowrap hidden sm:inline">
            Issue #{formatSerial(issue.serialNumber)}
          </span>
          <IssueStatusText status={issue.status} />
        </div>
      </div>

      <article className="flex-1 w-full max-w-[840px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-8">
        {/* Issue header (GitHub Issue / PR style) */}
        <section className="space-y-4 pb-6 border-b border-slate-200">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono-num text-xs text-slate-500">
              <span className="font-semibold text-red-600">
                Issue #{formatSerial(issue.serialNumber)}
              </span>
              <span aria-hidden="true">·</span>
              <span>Job ID #{formatSerial(issue.jobSerialNumber)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-sans font-medium text-slate-600">{originLabel}</span>
              <span aria-hidden="true">·</span>
              <span>Opened {formatTimestamp(issue.createdAt)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {messageCount} {messageCount === 1 ? 'message' : 'messages'}
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 m-0 leading-tight">
              {issue.jobTitle}
            </h1>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-500">
                <span>{issue.company || 'Independent Opportunity'}</span>
                {issue.lastUserReplyAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num text-xs text-indigo-600">
                      Last user reply {formatTimestamp(issue.lastUserReplyAt)}
                    </span>
                  </>
                )}
              </div>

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
          </div>

          {mode === 'agent' && onSetStatus && (
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-500">Issue stage</span>
              <Radio.Group
                value={issue.status}
                disabled={updatingStatus}
                onChange={(e) => void handleStatusChange(e.target.value as IssueStatus)}
                optionType="button"
                buttonStyle="solid"
                options={STATUS_OPTIONS}
                className="flex flex-wrap"
              />
            </div>
          )}

          {mode === 'user' && onSetStatus && issue.status === 'marked_for_review' && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="text-sm font-semibold text-amber-900">
                  Marked for your review
                </div>
                <p className="text-xs text-amber-800 m-0">
                  Satisfied with the agent&apos;s changes? Mark this issue resolved — or reply below
                  to send it back to Pending.
                </p>
              </div>
              <Button
                type="primary"
                loading={updatingStatus}
                icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                onClick={() => void handleStatusChange('resolved')}
                className="h-10 px-5 whitespace-nowrap shrink-0 !bg-emerald-600 hover:!bg-emerald-700 !border-emerald-600"
              >
                Mark as Resolved
              </Button>
            </div>
          )}
        </section>

        {/* Conversational Timeline */}
        <section aria-label="Issue conversation" className="relative">
          {/* Continuous hairline connector behind avatars */}
          <div
            className="hidden sm:block absolute left-[17px] top-5 bottom-5 w-px bg-slate-200"
            aria-hidden="true"
          />

          <div className="space-y-5">
            {issue.messages.map((entry, idx) => {
              const isJobFeedbackSeed =
                idx === 0 && issue.source === 'job_feedback' && entry.sender === 'agent';
              const isInitialReport = idx === 0 && !isJobFeedbackSeed;
              const isUserMsg = entry.sender === 'user';
              const isSelf = entry.sender === mode;

              const headerClass = isJobFeedbackSeed
                ? 'bg-[#F8FAFC] border-b border-slate-200'
                : isInitialReport && !isUserMsg
                  ? 'bg-red-50/75 border-b border-red-200/80'
                  : isUserMsg
                    ? 'bg-indigo-50/60 border-b border-indigo-200/80'
                    : 'bg-[#F8FAFC] border-b border-slate-200';

              const cardBorderClass = isJobFeedbackSeed
                ? 'border-slate-200'
                : isInitialReport && !isUserMsg
                  ? 'border-red-200/90'
                  : isUserMsg
                    ? 'border-indigo-200/90'
                    : 'border-slate-200';

              const avatarClass = isJobFeedbackSeed
                ? 'bg-slate-800 text-white border-slate-800'
                : isInitialReport && !isUserMsg
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : isUserMsg
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-800 text-white border-slate-800';

              const roleLabel = isJobFeedbackSeed
                ? 'AI Modifications'
                : isInitialReport
                  ? isUserMsg
                    ? isSelf
                      ? 'You raised this issue'
                      : 'User raised this issue'
                    : 'Agent reported this issue'
                  : isUserMsg
                    ? isSelf
                      ? 'You replied'
                      : 'User replied'
                    : isSelf
                      ? 'You commented'
                      : 'Agent commented';

              return (
                <div key={entry.id || `msg-${idx}`} className="relative flex gap-3 sm:gap-4">
                  <div
                    className={`hidden sm:flex relative z-10 h-9 w-9 rounded-full border items-center justify-center shrink-0 mt-0.5 ${avatarClass}`}
                    aria-hidden="true"
                  >
                    {isInitialReport && !isUserMsg ? (
                      <AlertCircle className="h-4 w-4" />
                    ) : isUserMsg ? (
                      <UserIcon className="h-4 w-4" />
                    ) : (
                      <Bot className="h-4 w-4" />
                    )}
                  </div>

                  <div
                    className={`flex-1 min-w-0 rounded-lg border bg-white overflow-hidden ${cardBorderClass}`}
                  >
                    <div
                      className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${headerClass}`}
                    >
                      <span className="font-semibold text-slate-800">{roleLabel}</span>
                      <span className="font-mono-num text-slate-500">
                        {formatTimestamp(entry.createdAt)}
                      </span>
                    </div>
                    <div className="px-4 py-3.5 text-[15px] leading-relaxed text-slate-800 whitespace-pre-line break-words">
                      {entry.body}
                    </div>
                  </div>
                </div>
              );
            })}

            {issue.status === 'marked_for_review' && (
              <div className="relative flex items-center gap-3 sm:gap-4 py-1">
                <div
                  className="relative z-10 h-9 w-9 rounded-full bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <Eye className="h-4 w-4" />
                </div>
                <div className="text-sm text-slate-600">
                  <span className="font-medium text-amber-700">Marked for Review</span>
                  {issue.reviewedAt && (
                    <span className="font-mono-num text-xs text-slate-500">
                      {' '}
                      · {formatTimestamp(issue.reviewedAt)}
                    </span>
                  )}
                </div>
              </div>
            )}

            {issue.status === 'resolved' && (
              <div className="relative flex items-center gap-3 sm:gap-4 py-1">
                <div
                  className="relative z-10 h-9 w-9 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <div className="text-sm text-slate-600">
                  <span className="font-medium text-emerald-700">Resolved</span>
                  {issue.resolvedAt && (
                    <span className="font-mono-num text-xs text-slate-500">
                      {' '}
                      · {formatTimestamp(issue.resolvedAt)}
                    </span>
                  )}
                </div>
              </div>
            )}

            <div ref={timelineEndRef} />

            {/* Reply Composer */}
            <div className="relative flex gap-3 sm:gap-4 pt-2">
              <div
                className={`hidden sm:flex relative z-10 h-9 w-9 rounded-full border items-center justify-center shrink-0 mt-0.5 ${
                  mode === 'user'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-800 text-white border-slate-800'
                }`}
                aria-hidden="true"
              >
                {mode === 'user' ? (
                  <UserIcon className="h-4 w-4" />
                ) : (
                  <Bot className="h-4 w-4" />
                )}
              </div>

              <div className="flex-1 min-w-0 rounded-lg border border-slate-300 bg-white overflow-hidden">
                <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="issue-thread-composer"
                    className="text-xs font-semibold text-slate-800"
                  >
                    {mode === 'user' ? 'Write a reply to Agent' : 'Write a reply to User'}
                  </label>
                  <span className="text-[11px] text-slate-400">
                    {isLimitReached
                      ? `Limit reached (${LIMITS.maxIssueMessages} messages)`
                      : 'Ctrl/⌘ + Enter to send'}
                  </span>
                </div>

                <div className="p-3 sm:p-4 space-y-3">
                  <TextArea
                    id="issue-thread-composer"
                    value={draft}
                    disabled={isLimitReached || submitting}
                    maxLength={LIMITS.maxIssueMessage}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isLimitReached) {
                        e.preventDefault();
                        void handleSend();
                      }
                    }}
                    placeholder={
                      mode === 'user'
                        ? userWillReopen
                          ? 'Request further changes or explain what still needs updating...'
                          : 'Answer the agent, share missing info, or give instructions...'
                        : 'Describe the changes made, ask a follow-up question, or mark for review...'
                    }
                    rows={4}
                    style={{ fontSize: 15, lineHeight: 1.6 }}
                  />

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {mode === 'user' ? (
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span>
                          {userWillReopen
                            ? 'Sending a reply moves this thread back to Pending and notifies the Agent.'
                            : 'Notifies the Agent. Status stays unchanged until the Agent updates it.'}
                        </span>
                        {onSetStatus &&
                          issue.createdBy === 'user' &&
                          issue.status !== 'resolved' &&
                          issue.status !== 'marked_for_review' && (
                            <Button
                              size="small"
                              loading={updatingStatus}
                              icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() => void handleStatusChange('resolved')}
                              className="h-8 px-3 text-emerald-700 border-emerald-200 hover:!border-emerald-500 hover:!text-emerald-800 whitespace-nowrap"
                            >
                              Mark as Resolved
                            </Button>
                          )}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span>After sending:</span>
                        <Select
                          size="small"
                          value={replyTargetStatus}
                          onChange={(val) => setReplyTargetStatus(val)}
                          options={STATUS_OPTIONS.map((opt) => ({
                            value: opt.value,
                            label: opt.label,
                          }))}
                          className="min-w-[175px]"
                        />
                      </div>
                    )}

                    <Button
                      type="primary"
                      size="large"
                      loading={submitting}
                      disabled={isLimitReached || !draft.trim()}
                      icon={<Send className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => void handleSend()}
                      className="h-10 px-6 whitespace-nowrap shrink-0 self-end sm:self-auto"
                    >
                      Send Reply
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {mode === 'agent' && onDelete && (
          <section className="pt-6 border-t border-slate-200 flex items-center justify-start">
            <Popconfirm
              title="Delete this issue thread?"
              description="Removes the entire conversation from Firestore for both Agent and User."
              okText="Delete"
              okButtonProps={{ danger: true, loading: deleting }}
              onConfirm={() => void handleDelete()}
            >
              <Button
                danger
                type="text"
                loading={deleting}
                icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                className="h-9 px-3"
              >
                Delete Issue Thread
              </Button>
            </Popconfirm>
          </section>
        )}
      </article>
    </div>
  );
}
