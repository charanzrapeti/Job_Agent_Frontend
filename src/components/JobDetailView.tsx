import { useEffect, useState } from 'react';
import { App, Button, Form, Input, Popconfirm, Select } from 'antd';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  HelpCircle,
  Pencil,
  Play,
  Plus,
  Send,
  Trash2,
  User as UserIcon,
  Wrench,
} from 'lucide-react';
import { DOCUMENT_CATEGORY_LABELS, DOCUMENT_CATEGORY_OPTIONS } from '../store/seedData';
import { LIMITS } from '../firebase/validators';
import type {
  JobDocumentInput,
  JobRecord,
  PushUpdateInput,
  UpdateStatus,
} from '../types';
import { getDocumentIcon } from './MyDocumentsView';
import {
  CompletedJobStatusText,
  formatPostedLabel,
  formatSerial,
  formatTimestamp,
  getJobTabForStatus,
  IssueRaiserBadge,
  JOB_STATUS_META,
  JOB_TAB_LABELS,
  JobStatusText,
  UpdateStatusText,
} from './StatusIndicator';

const { TextArea } = Input;

interface JobDetailViewProps {
  job: JobRecord;
  actor: 'user' | 'agent';
  onBack: () => void;
  onEditJob?: (job: JobRecord) => void;
  onApprove?: (id: string, humanInputs: string) => Promise<boolean>;
  onReject?: (id: string) => Promise<boolean>;
  onGiveFeedback?: (id: string, comment: string) => Promise<boolean>;
  onPickUpQueuedJob?: (id: string) => Promise<boolean>;
  onCompleteJob?: (id: string) => Promise<boolean>;
  onRaiseAgentIssue?: (id: string, comment: string) => Promise<boolean>;
  onPickUpIssue?: (id: string) => Promise<boolean>;
  onReplyUserIssue?: (id: string, comment: string) => Promise<boolean>;
  onReplyAgentChanges?: (
    id: string,
    comment: string,
    documents?: JobDocumentInput[],
    aiModifications?: string,
  ) => Promise<boolean>;
  onAskAgentQuestion?: (id: string, question: string) => Promise<boolean>;
  onResolveIssue?: (id: string, actor: 'user' | 'agent') => Promise<boolean>;
  onAbortIssue?: (id: string) => Promise<boolean>;
  onSaveDocuments?: (
    id: string,
    documents: JobDocumentInput[],
    aiModifications?: string,
  ) => Promise<boolean>;
  onPushUpdate?: (id: string, input: PushUpdateInput) => Promise<boolean>;
  onMarkIssueSeen?: (id: string, viewer: 'user' | 'agent') => Promise<void>;
}

const MESSAGE_KIND_LABELS: Record<string, string> = {
  feedback: 'User feedback · Raised User Issue',
  issue_report: 'Agent blocker · Raised Agent Issue',
  changes_reply: 'Agent updated files & replied',
  question: 'Agent asked a question',
  reply: 'User replied',
  resolution: 'Status update',
};

export function JobDetailView({
  job,
  actor,
  onBack,
  onEditJob,
  onApprove,
  onReject,
  onGiveFeedback,
  onPickUpQueuedJob,
  onCompleteJob,
  onRaiseAgentIssue,
  onPickUpIssue,
  onReplyUserIssue,
  onReplyAgentChanges,
  onAskAgentQuestion,
  onResolveIssue,
  onAbortIssue,
  onSaveDocuments,
  onPushUpdate,
  onMarkIssueSeen,
}: JobDetailViewProps) {
  const { message } = App.useApp();

  const [commentText, setCommentText] = useState('');
  const [agentIssueText, setAgentIssueText] = useState('');
  const [agentQuestionText, setAgentQuestionText] = useState('');
  const [editableAiMods, setEditableAiMods] = useState(job.aiModifications);
  const [editableDocs, setEditableDocs] = useState<JobDocumentInput[]>(() =>
    job.documents.map((d) => ({
      id: d.id,
      category: d.category,
      title: d.title,
      overleafUrl: d.overleafUrl,
      description: d.description,
    })),
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [updateForm] = Form.useForm<{
    status: Exclude<UpdateStatus, 'waiting'>;
    headline: string;
    summary: string;
  }>();

  // Reset local composers when navigating to another job or when job docs update remotely
  useEffect(() => {
    setCommentText('');
    setAgentIssueText('');
    setAgentQuestionText('');
  }, [job.id]);

  useEffect(() => {
    setEditableAiMods(job.aiModifications);
    setEditableDocs(
      job.documents.map((d) => ({
        id: d.id,
        category: d.category,
        title: d.title,
        overleafUrl: d.overleafUrl,
        description: d.description,
      })),
    );
  }, [job.id, job.aiModifications, job.documents]);

  // Clear unread indicator when opening a job with an active/resolved issue thread
  useEffect(() => {
    if (!onMarkIssueSeen || !job.issue) return;
    if (job.status === 'REJECTED' || job.status === 'ABORTED' || job.status === 'COMPLETED') {
      return;
    }
    if (actor === 'user' && job.issue.hasUnreadForUser) {
      void onMarkIssueSeen(job.id, 'user');
    } else if (actor === 'agent' && job.issue.hasUnreadForAgent) {
      void onMarkIssueSeen(job.id, 'agent');
    }
  }, [actor, job.id, job.status, job.issue, onMarkIssueSeen]);

  const currentTab = getJobTabForStatus(job.status);
  const tabDisplayLabel = currentTab ? JOB_TAB_LABELS[currentTab] : 'Archived';
  const statusMeta = JOB_STATUS_META[job.status];
  const issue = job.issue;
  const threadMessages = issue?.messages ?? [];
  const lastThreadMessage =
    threadMessages.length > 0 ? threadMessages[threadMessages.length - 1] : null;
  const isCompleted = job.status === 'COMPLETED';
  const isTerminal = job.status === 'REJECTED' || job.status === 'ABORTED' || isCompleted;
  const isIssueTabStatus =
    job.status === 'CHANGES_REQUESTED' ||
    job.status === 'ISSUE' ||
    job.status === 'PENDING' ||
    job.status === 'WORKING';

  const canAgentEditDocs =
    actor === 'agent' && (job.status === 'PROCESSING' || job.status === 'WORKING');

  const userCanResolve =
    actor === 'user' && job.status === 'PENDING' && issue?.issueType === 'user';

  const agentCanResolve =
    actor === 'agent' &&
    job.status === 'WORKING' &&
    issue?.issueType === 'agent' &&
    Boolean(issue?.userRepliedToCurrentIssue);

  const handleCopyLink = async (url: string, label: string) => {
    if (!url) {
      message.warning(`No Overleaf URL attached for ${label}.`);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      message.success(`${label} link copied`);
    } catch {
      message.info('Copy is unavailable in this browser context.');
    }
  };

  const runAction = async (key: string, fn: () => Promise<boolean>, successMsg: string) => {
    setBusyAction(key);
    try {
      const ok = await fn();
      if (ok) {
        message.success(successMsg);
        return true;
      }
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdateEditableDoc = (index: number, patch: Partial<JobDocumentInput>) => {
    setEditableDocs((prev) => prev.map((d, idx) => (idx === index ? { ...d, ...patch } : d)));
  };

  const handleAddEditableDoc = () => {
    if (editableDocs.length >= LIMITS.maxDocumentsPerJob) {
      message.warning(`Maximum ${LIMITS.maxDocumentsPerJob} documents per job.`);
      return;
    }
    setEditableDocs((prev) => [
      ...prev,
      { category: 'others', title: '', overleafUrl: '', description: '' },
    ]);
  };

  const handleRemoveEditableDoc = (index: number) => {
    setEditableDocs((prev) => prev.filter((_, idx) => idx !== index));
  };

  return (
    <div className="min-h-[calc(100vh-60px)] bg-white flex flex-col">
      {/* Sticky Top Bar */}
      <div className="sticky top-[60px] z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-10 h-14 flex items-center justify-between gap-3 overflow-x-auto">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0 py-2"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Back to {tabDisplayLabel}</span>
        </button>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="font-mono-num text-xs text-slate-500 whitespace-nowrap">
            #{formatSerial(job.serialNumber)}
          </span>
          {issue && <IssueRaiserBadge issueType={issue.issueType} />}
          {job.status === 'COMPLETED' ? (
            <CompletedJobStatusText updateStatus={job.update.status} boxed />
          ) : (
            <JobStatusText status={job.status} boxed />
          )}
        </div>
      </div>

      <article className="flex-1 w-full max-w-[860px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-8">
        {/* Header Metadata */}
        <section className="space-y-3 pb-6 border-b border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              Tab: <strong className="text-slate-800">{tabDisplayLabel}</strong> ·{' '}
              {statusMeta.subtitle}
            </span>
            <span className="font-mono-num text-xs text-slate-400">
              Updated {formatTimestamp(job.updatedAt)}
            </span>
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 m-0 leading-tight">
            {job.title}
          </h1>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-500">
            <span>{job.company}</span>
            <span aria-hidden="true">·</span>
            <span>{job.location}</span>
            <span aria-hidden="true">·</span>
            <span>{job.workMode}</span>
            {formatPostedLabel(job.postedDate) && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-xs font-medium text-indigo-600">
                  {formatPostedLabel(job.postedDate)}
                </span>
              </>
            )}
          </div>

          {job.applicationUrl && (
            <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <span className="text-slate-500 shrink-0">Application Link:</span>
              <a
                href={job.applicationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-indigo-600 hover:text-indigo-800 hover:underline font-medium break-all"
              >
                <span>{job.applicationUrl}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </a>
            </div>
          )}

          {(job.approvedAt || job.completedAt || job.rejectedAt || job.abortedAt) && (
            <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-num text-xs text-slate-500">
              {job.approvedAt && <span>Approved {formatTimestamp(job.approvedAt)}</span>}
              {job.completedAt && (
                <span className="text-emerald-700">
                  Completed {formatTimestamp(job.completedAt)}
                </span>
              )}
              {job.rejectedAt && <span className="text-red-700">Rejected {formatTimestamp(job.rejectedAt)}</span>}
              {job.abortedAt && <span className="text-rose-700">Aborted {formatTimestamp(job.abortedAt)}</span>}
            </div>
          )}
        </section>

        {/* Stage & Grouped User / Agent Actions Panel */}
        <section
          className={`rounded-xl border p-5 space-y-5 ${
            isIssueTabStatus && issue
              ? issue.issueType === 'user'
                ? 'border-emerald-300 bg-emerald-50/35'
                : 'border-orange-300 bg-orange-50/35'
              : isCompleted
                ? 'border-emerald-200 bg-emerald-50/40'
                : isTerminal
                  ? 'border-red-200 bg-red-50/40'
                  : 'border-slate-200 bg-[#F8FAFC]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Current Stage
              </span>
              {job.status === 'COMPLETED' ? (
                <CompletedJobStatusText updateStatus={job.update.status} boxed />
              ) : (
                <JobStatusText status={job.status} boxed />
              )}
              {issue && <IssueRaiserBadge issueType={issue.issueType} />}
            </div>
            <span className="text-xs text-slate-500">
              Viewing as <strong>{actor === 'user' ? 'User' : 'Agent'}</strong>
            </span>
          </div>

          {isTerminal ? (
            isCompleted ? (
              <div className="rounded-lg border border-emerald-200 bg-white px-4 py-3 text-sm text-emerald-800">
                <strong>COMPLETED</strong> — the job application has been completed and moved to the{' '}
                <strong>Completed</strong> tab.
              </div>
            ) : (
              <div className="rounded-lg border border-red-200 bg-white px-4 py-3 text-sm text-red-800">
                <strong>{job.status}</strong> is a terminal end state. No further actions are
                allowed for either User or Agent.
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* USER ACTIONS GROUP */}
              <div
                className={`rounded-lg border p-4 space-y-3 bg-white ${
                  actor === 'user' ? 'border-indigo-300' : 'border-slate-200 opacity-85'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <UserIcon className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                    <span>User Actions</span>
                  </span>
                  {actor !== 'user' && (
                    <span className="text-[11px] text-slate-400">User portal only</span>
                  )}
                </div>

                {job.status === 'FILTERED' && (
                  <div className="space-y-3">
                    <ul className="text-xs text-slate-600 space-y-1 m-0 pl-4 list-disc">
                      <li>
                        <strong>Approve</strong> → <code>QUEUED</code> (Approved / Queue tab)
                      </li>
                      <li>
                        <strong>Give feedback</strong> → <code>CHANGES_REQUESTED</code> (Issues tab ·
                        User issue)
                      </li>
                      <li>
                        <strong>Reject</strong> → <code>REJECTED</code> (End of cycle)
                      </li>
                    </ul>
                    {actor === 'user' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {onApprove && (
                          <Button
                            type="primary"
                            icon={<Check className="h-4 w-4" aria-hidden="true" />}
                            loading={busyAction === 'approve'}
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              void runAction(
                                'approve',
                                () => onApprove(job.id, commentText.trim() || job.humanInputs),
                                'Approved — moved to Approved / Queue as QUEUED',
                              )
                            }
                            className="h-9 px-4"
                          >
                            Approve
                          </Button>
                        )}
                        {onReject && (
                          <Popconfirm
                            title="Reject this job?"
                            description="Marks this job as REJECTED and removes it from Filtered (end of cycle)."
                            okText="Reject"
                            okButtonProps={{ danger: true, loading: busyAction === 'reject' }}
                            onConfirm={() =>
                              void runAction(
                                'reject',
                                () => onReject(job.id),
                                'Job marked as REJECTED',
                              )
                            }
                          >
                            <Button
                              danger
                              loading={busyAction === 'reject'}
                              disabled={Boolean(busyAction)}
                              className="h-9 px-4"
                            >
                              Reject
                            </Button>
                          </Popconfirm>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {(job.status === 'QUEUED' || job.status === 'PROCESSING') && (
                  <p className="text-xs text-slate-500 m-0">
                    No user actions available while this job is{' '}
                    <strong>{job.status}</strong> in Approved / Queue.
                  </p>
                )}

                {job.status === 'CHANGES_REQUESTED' && (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-600 m-0">
                      Waiting for Agent to pick up your feedback. You may still{' '}
                      <strong>Abort</strong> → <code>ABORTED</code> (End of cycle).
                    </p>
                    {actor === 'user' && onAbortIssue && (
                      <Popconfirm
                        title="Abort this issue?"
                        description="Marks this job as ABORTED and closes the issue (end of cycle)."
                        okText="Abort Issue"
                        okButtonProps={{ danger: true, loading: busyAction === 'abort' }}
                        onConfirm={() =>
                          void runAction(
                            'abort',
                            () => onAbortIssue(job.id),
                            'Issue aborted — status set to ABORTED',
                          )
                        }
                      >
                        <Button
                          danger
                          icon={<Ban className="h-4 w-4" aria-hidden="true" />}
                          loading={busyAction === 'abort'}
                          disabled={Boolean(busyAction)}
                          className="h-9 px-4"
                        >
                          Abort
                        </Button>
                      </Popconfirm>
                    )}
                  </div>
                )}

                {job.status === 'ISSUE' && (
                  <div className="space-y-3">
                    <ul className="text-xs text-slate-600 space-y-1 m-0 pl-4 list-disc">
                      <li>
                        <strong>Reply / Give feedback</strong> → <code>PENDING</code> (Issues tab)
                      </li>
                      <li>
                        <strong>Abort</strong> → <code>ABORTED</code> (End of cycle)
                      </li>
                    </ul>
                    <p className="text-[11px] text-orange-800 m-0">
                      Only the Agent can mark an Agent Issue resolved after reading your reply.
                    </p>
                    {actor === 'user' && onAbortIssue && (
                      <Popconfirm
                        title="Abort this issue?"
                        description="Marks this job as ABORTED and closes the issue (end of cycle)."
                        okText="Abort Issue"
                        okButtonProps={{ danger: true, loading: busyAction === 'abort' }}
                        onConfirm={() =>
                          void runAction(
                            'abort',
                            () => onAbortIssue(job.id),
                            'Issue aborted — status set to ABORTED',
                          )
                        }
                      >
                        <Button
                          danger
                          icon={<Ban className="h-4 w-4" aria-hidden="true" />}
                          loading={busyAction === 'abort'}
                          disabled={Boolean(busyAction)}
                          className="h-9 px-4"
                        >
                          Abort
                        </Button>
                      </Popconfirm>
                    )}
                  </div>
                )}

                {job.status === 'PENDING' && (
                  <div className="space-y-3">
                    <ul className="text-xs text-slate-600 space-y-1 m-0 pl-4 list-disc">
                      <li>
                        <strong>Reply / Ask another question</strong> → stays <code>PENDING</code>
                      </li>
                      {issue?.issueType === 'user' ? (
                        <li>
                          <strong>Mark as Resolved</strong> (User issue only) →{' '}
                          <code>RESOLVED</code> → auto-moves to <code>QUEUED</code>
                        </li>
                      ) : (
                        <li className="text-orange-800">
                          Agent issue: only the Agent can mark this resolved after reviewing your
                          reply.
                        </li>
                      )}
                      <li>
                        <strong>Abort</strong> → <code>ABORTED</code> (End of cycle)
                      </li>
                    </ul>
                    {actor === 'user' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {userCanResolve && onResolveIssue && (
                          <Button
                            type="primary"
                            icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                            loading={busyAction === 'resolve-user'}
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              void runAction(
                                'resolve-user',
                                () => onResolveIssue(job.id, 'user'),
                                'Issue marked as Resolved — moved automatically to Approved / Queue as QUEUED',
                              )
                            }
                            className="h-9 px-4 bg-emerald-700 hover:!bg-emerald-800"
                          >
                            Mark as Resolved
                          </Button>
                        )}
                        {onAbortIssue && (
                          <Popconfirm
                            title="Abort this issue?"
                            description="Marks this job as ABORTED and closes the issue (end of cycle)."
                            okText="Abort Issue"
                            okButtonProps={{ danger: true, loading: busyAction === 'abort' }}
                            onConfirm={() =>
                              void runAction(
                                'abort',
                                () => onAbortIssue(job.id),
                                'Issue aborted — status set to ABORTED',
                              )
                            }
                          >
                            <Button
                              danger
                              icon={<Ban className="h-4 w-4" aria-hidden="true" />}
                              loading={busyAction === 'abort'}
                              disabled={Boolean(busyAction)}
                              className="h-9 px-4"
                            >
                              Abort
                            </Button>
                          </Popconfirm>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {job.status === 'WORKING' && (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-600 m-0">
                      Agent is actively working on this issue. You may still <strong>Abort</strong>{' '}
                      → <code>ABORTED</code> (End of cycle).
                    </p>
                    {actor === 'user' && onAbortIssue && (
                      <Popconfirm
                        title="Abort this issue?"
                        description="Marks this job as ABORTED and closes the issue (end of cycle)."
                        okText="Abort Issue"
                        okButtonProps={{ danger: true, loading: busyAction === 'abort' }}
                        onConfirm={() =>
                          void runAction(
                            'abort',
                            () => onAbortIssue(job.id),
                            'Issue aborted — status set to ABORTED',
                          )
                        }
                      >
                        <Button
                          danger
                          icon={<Ban className="h-4 w-4" aria-hidden="true" />}
                          loading={busyAction === 'abort'}
                          disabled={Boolean(busyAction)}
                          className="h-9 px-4"
                        >
                          Abort
                        </Button>
                      </Popconfirm>
                    )}
                  </div>
                )}
              </div>

              {/* AGENT ACTIONS GROUP */}
              <div
                className={`rounded-lg border p-4 space-y-3 bg-white ${
                  actor === 'agent' ? 'border-indigo-300' : 'border-slate-200 opacity-85'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <Bot className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
                    <span>Agent Actions</span>
                  </span>
                  {actor !== 'agent' && (
                    <span className="text-[11px] text-slate-400">Agent portal only</span>
                  )}
                </div>

                {job.status === 'FILTERED' && (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-600 m-0">
                      <strong>Edit Job / AI Modifications</strong> → stays{' '}
                      <code>FILTERED</code>. Waiting for User Approve, Give feedback, or Reject.
                    </p>
                    {actor === 'agent' && onEditJob && (
                      <Button
                        icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => onEditJob(job)}
                        className="h-9 px-4"
                      >
                        Edit Job &amp; AI Edits
                      </Button>
                    )}
                  </div>
                )}

                {job.status === 'QUEUED' && (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-600 m-0">
                      <strong>Pick up job</strong> → <code>PROCESSING</code> (starts applying for
                      the job in Approved / Queue).
                    </p>
                    {actor === 'agent' && onPickUpQueuedJob && (
                      <Button
                        type="primary"
                        icon={<Play className="h-4 w-4" aria-hidden="true" />}
                        loading={busyAction === 'pickup-job'}
                        disabled={Boolean(busyAction)}
                        onClick={() =>
                          void runAction(
                            'pickup-job',
                            () => onPickUpQueuedJob(job.id),
                            'Job picked up — status is now PROCESSING',
                          )
                        }
                        className="h-9 px-4"
                      >
                        Pick up job
                      </Button>
                    )}
                  </div>
                )}

                {job.status === 'PROCESSING' && (
                  <div className="space-y-3">
                    <ul className="text-xs text-slate-600 space-y-1 m-0 pl-4 list-disc">
                      <li>
                        <strong>Completed</strong> → <code>COMPLETED</code> (Application submitted
                        · moves to Completed tab)
                      </li>
                      <li>
                        <strong>Raise issue</strong> → <code>ISSUE</code> (Issues tab · Agent
                        issue, orange)
                      </li>
                    </ul>
                    {actor === 'agent' && (
                      <div className="space-y-3 pt-1">
                        {onCompleteJob && (
                          <Button
                            type="primary"
                            icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                            loading={busyAction === 'complete-job'}
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              void runAction(
                                'complete-job',
                                () => onCompleteJob(job.id),
                                'Application marked Completed — moved to Completed tab',
                              )
                            }
                            className="h-9 px-4 bg-emerald-600 hover:!bg-emerald-700 border-emerald-600"
                          >
                            Completed
                          </Button>
                        )}
                        {onRaiseAgentIssue && (
                          <div className="space-y-2 pt-2 border-t border-slate-100">
                            <TextArea
                              rows={2}
                              value={agentIssueText}
                              maxLength={LIMITS.maxIssueMessage}
                              onChange={(e) => setAgentIssueText(e.target.value)}
                              placeholder="Describe the blocker or missing detail needed from the User..."
                            />
                            <Button
                              danger
                              type="primary"
                              icon={<AlertCircle className="h-4 w-4" aria-hidden="true" />}
                              loading={busyAction === 'raise-issue'}
                              disabled={!agentIssueText.trim() || Boolean(busyAction)}
                              onClick={async () => {
                                const ok = await runAction(
                                  'raise-issue',
                                  () => onRaiseAgentIssue(job.id, agentIssueText),
                                  'Agent issue raised — moved to Issues as ISSUE',
                                );
                                if (ok) setAgentIssueText('');
                              }}
                              className="h-9 px-4 bg-orange-600 hover:!bg-orange-700 border-orange-600"
                            >
                              Raise issue
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {(job.status === 'CHANGES_REQUESTED' || job.status === 'PENDING') && (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-600 m-0">
                      <strong>Pick up</strong> → <code>WORKING</code> (starts working on this
                      issue conversation).
                    </p>
                    {actor === 'agent' && onPickUpIssue && (
                      <Button
                        type="primary"
                        icon={<Wrench className="h-4 w-4" aria-hidden="true" />}
                        loading={busyAction === 'pickup-issue'}
                        disabled={Boolean(busyAction)}
                        onClick={() =>
                          void runAction(
                            'pickup-issue',
                            () => onPickUpIssue(job.id),
                            'Issue picked up — status is now WORKING',
                          )
                        }
                        className="h-9 px-4"
                      >
                        Pick up
                      </Button>
                    )}
                  </div>
                )}

                {job.status === 'ISSUE' && (
                  <p className="text-xs text-slate-500 m-0">
                    Waiting for User to reply to this Agent issue (<code>ISSUE</code> →{' '}
                    <code>PENDING</code>) before you can resolve or work further.
                  </p>
                )}

                {job.status === 'WORKING' && (
                  <div className="space-y-3">
                    <ul className="text-xs text-slate-600 space-y-1 m-0 pl-4 list-disc">
                      <li>
                        <strong>Edit files &amp; Reply</strong> → <code>PENDING</code> (Issues tab)
                      </li>
                      <li>
                        <strong>Ask another question</strong> → <code>PENDING</code> (Issues tab)
                      </li>
                      {issue?.issueType === 'agent' ? (
                        <li>
                          <strong>Mark as Resolved</strong> (Agent issue only, after reading user
                          reply) → <code>RESOLVED</code> → auto-moves to <code>QUEUED</code>
                        </li>
                      ) : (
                        <li className="text-emerald-800">
                          User issue: only the User can mark this resolved after reviewing your
                          changes.
                        </li>
                      )}
                    </ul>
                    {actor === 'agent' && agentCanResolve && onResolveIssue && (
                      <Button
                        type="primary"
                        icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                        loading={busyAction === 'resolve-agent'}
                        disabled={Boolean(busyAction)}
                        onClick={() =>
                          void runAction(
                            'resolve-agent',
                            () => onResolveIssue(job.id, 'agent'),
                            'Agent issue marked as Resolved — moved automatically to Approved / Queue as QUEUED',
                          )
                        }
                        className="h-9 px-4 bg-orange-600 hover:!bg-orange-700 border-orange-600"
                      >
                        Mark as Resolved
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Employer Updates Card (when present) */}
        {job.update.status !== 'waiting' && (
          <section className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <UpdateStatusText status={job.update.status} />
              <span className="font-mono-num text-xs text-slate-500">
                {formatTimestamp(job.update.updatedAt)}
              </span>
            </div>
            <p className="text-sm font-medium text-slate-900 m-0">{job.update.headline}</p>
            <p className="text-sm text-slate-600 m-0 leading-relaxed">{job.update.summary}</p>
          </section>
        )}

        {/* Job Description */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-slate-900 m-0">
            Job Description
          </h2>
          <div className="text-[15px] leading-relaxed text-slate-700 whitespace-pre-line">
            {job.description || 'No job description provided yet.'}
          </div>
        </section>

        {/* AI Modifications + Single Conversational Thread */}
        <section className="space-y-5 pt-7 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="font-display text-base font-semibold text-slate-900 m-0">
                AI Modifications &amp; Issue Conversation Thread
              </h2>
              <p className="text-xs text-slate-500 m-0">
                Single continuous conversation per job shared live between User and Agent.
              </p>
            </div>
            {issue && <IssueRaiserBadge issueType={issue.issueType} />}
          </div>

          {/* Proposed AI Modifications Baseline */}
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-2 bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <Bot className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                <span>AI Modifications</span>
              </span>
              <span className="text-slate-500">Prepared by Agent</span>
            </div>
            {canAgentEditDocs ? (
              <div className="p-3 sm:p-4">
                <TextArea
                  rows={4}
                  maxLength={LIMITS.maxAiModifications}
                  value={editableAiMods}
                  onChange={(e) => setEditableAiMods(e.target.value)}
                  placeholder="Update AI modifications summary..."
                />
              </div>
            ) : (
              <div className="px-4 py-3 text-[14.5px] leading-relaxed text-slate-700 whitespace-pre-line break-words">
                {job.aiModifications ||
                  'The AI agent has not listed modifications for this job yet.'}
              </div>
            )}
          </div>

          {/* Single Conversational Issue Thread */}
          {threadMessages.length > 0 && (
            <div
              className={`rounded-xl border p-4 sm:p-5 space-y-4 ${
                issue?.issueType === 'user'
                  ? 'border-emerald-200 bg-emerald-50/20'
                  : 'border-orange-200 bg-orange-50/20'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {issue && <IssueRaiserBadge issueType={issue.issueType} />}
                  <span className="font-mono-num text-xs text-slate-500">
                    {threadMessages.length} {threadMessages.length === 1 ? 'message' : 'messages'}
                  </span>
                </div>
                {issue && (
                  <span className="font-mono-num text-xs text-slate-500">
                    Thread state: <strong>{issue.state}</strong>
                  </span>
                )}
              </div>

              <div className="relative space-y-3.5">
                {threadMessages.map((entry, idx) => {
                  const isUserMsg = entry.sender === 'user';
                  const isResolution = entry.kind === 'resolution';
                  return (
                    <div key={entry.id || `jmsg-${idx}`} className="flex gap-3">
                      <div
                        className={`hidden sm:flex h-8 w-8 rounded-full border items-center justify-center shrink-0 mt-0.5 ${
                          isResolution
                            ? 'bg-slate-100 text-slate-700 border-slate-300'
                            : isUserMsg
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-orange-600 text-white border-orange-600'
                        }`}
                        aria-hidden="true"
                      >
                        {isResolution ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : isUserMsg ? (
                          <UserIcon className="h-4 w-4" />
                        ) : (
                          <Bot className="h-4 w-4" />
                        )}
                      </div>
                      <div
                        className={`flex-1 min-w-0 rounded-lg border bg-white overflow-hidden ${
                          isResolution
                            ? 'border-slate-300'
                            : isUserMsg
                              ? 'border-emerald-200'
                              : 'border-orange-200'
                        }`}
                      >
                        <div
                          className={`px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs border-b ${
                            isResolution
                              ? 'bg-slate-50 border-slate-200'
                              : isUserMsg
                                ? 'bg-emerald-50/70 border-emerald-200/80'
                                : 'bg-orange-50/70 border-orange-200/80'
                          }`}
                        >
                          <span className="font-semibold text-slate-800">
                            {MESSAGE_KIND_LABELS[entry.kind] ||
                              (isUserMsg ? 'User' : 'Agent')}
                          </span>
                          <span className="font-mono-num text-slate-500">
                            {formatTimestamp(entry.createdAt)}
                          </span>
                        </div>
                        <div className="px-3.5 py-2.5 text-[14.5px] leading-relaxed text-slate-800 whitespace-pre-line break-words">
                          {entry.body}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* User Composer: Give Feedback (FILTERED) or Reply (ISSUE / PENDING) */}
          {actor === 'user' &&
            (job.status === 'FILTERED' || job.status === 'ISSUE' || job.status === 'PENDING') && (
              <div className="rounded-lg border border-slate-300 bg-white overflow-hidden">
                <div className="px-4 py-2 bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-between gap-2">
                  <label
                    htmlFor="user-feedback-composer"
                    className="text-xs font-semibold text-slate-800"
                  >
                    {job.status === 'FILTERED'
                      ? 'Give Feedback (Raises User Issue · CHANGES_REQUESTED)'
                      : job.status === 'ISSUE'
                        ? 'Reply to Agent Issue (Moves to PENDING)'
                        : issue?.issueType === 'user'
                          ? 'Reply / Ask Another Question (Stays PENDING)'
                          : 'Reply / Give More Feedback (Stays PENDING)'}
                  </label>
                  <span className="text-[11px] text-slate-500">Ctrl/⌘ + Enter to send</span>
                </div>
                <div className="p-3 sm:p-4 space-y-3">
                  {job.status === 'PENDING' && issue?.issueType === 'user' && (
                    <p
                      className={`text-xs m-0 px-3 py-2 rounded-md border ${
                        lastThreadMessage?.sender === 'agent'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      {lastThreadMessage?.sender === 'agent'
                        ? 'The Agent replied above. Review the changes/message, then either Mark as Resolved or ask another question / request more changes below.'
                        : 'Waiting for the Agent to pick up and reply. You can still add another note below or mark the issue as resolved.'}
                    </p>
                  )}
                  <TextArea
                    id="user-feedback-composer"
                    rows={3}
                    value={commentText}
                    disabled={Boolean(busyAction)}
                    maxLength={LIMITS.maxIssueMessage}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={
                      job.status === 'FILTERED'
                        ? 'Request changes to the CV, motivation letter, or AI modifications...'
                        : job.status === 'PENDING' && issue?.issueType === 'user'
                          ? 'Ask another question or describe any further changes needed...'
                          : 'Write your reply or additional instructions for the agent...'
                    }
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-slate-500">
                      {job.status === 'FILTERED'
                        ? 'Sending feedback moves this job to Issues as a green User Issue (CHANGES_REQUESTED).'
                        : job.status === 'PENDING' && issue?.issueType === 'user'
                          ? 'Sending a reply notifies the Agent so they can pick it up and respond again.'
                          : 'Sending a reply notifies the Agent and keeps/moves this job to PENDING.'}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {userCanResolve && onResolveIssue && (
                        <Button
                          type="primary"
                          icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                          loading={busyAction === 'resolve-user'}
                          disabled={Boolean(busyAction)}
                          onClick={() =>
                            void runAction(
                              'resolve-user',
                              () => onResolveIssue(job.id, 'user'),
                              'Issue marked as Resolved — moved automatically to Approved / Queue as QUEUED',
                            )
                          }
                          className="h-9 px-4 bg-emerald-700 hover:!bg-emerald-800 whitespace-nowrap"
                        >
                          Mark as Resolved
                        </Button>
                      )}
                      <Button
                        type={userCanResolve ? 'default' : 'primary'}
                        icon={
                          job.status === 'PENDING' && issue?.issueType === 'user' ? (
                            <HelpCircle className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Send className="h-4 w-4" aria-hidden="true" />
                          )
                        }
                        loading={busyAction === 'user-send'}
                        disabled={!commentText.trim() || Boolean(busyAction)}
                        onClick={async () => {
                          const trimmed = commentText.trim();
                          if (!trimmed) return;
                          if (job.status === 'FILTERED' && onGiveFeedback) {
                            const ok = await runAction(
                              'user-send',
                              () => onGiveFeedback(job.id, trimmed),
                              'Feedback sent — User Issue created in Issues (CHANGES_REQUESTED)',
                            );
                            if (ok) setCommentText('');
                          } else if (
                            (job.status === 'ISSUE' || job.status === 'PENDING') &&
                            onReplyUserIssue
                          ) {
                            const ok = await runAction(
                              'user-send',
                              () => onReplyUserIssue(job.id, trimmed),
                              'Reply sent to Agent — status set to PENDING',
                            );
                            if (ok) setCommentText('');
                          }
                        }}
                        className="h-9 px-5 whitespace-nowrap"
                      >
                        {job.status === 'FILTERED'
                          ? 'Give feedback'
                          : job.status === 'PENDING' && issue?.issueType === 'user'
                            ? 'Send reply / Ask question'
                            : 'Send reply'}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            )}

          {/* Agent Composer when WORKING on an issue */}
          {actor === 'agent' && job.status === 'WORKING' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg border border-slate-300 bg-white overflow-hidden">
                  <div className="px-4 py-2 bg-[#F8FAFC] border-b border-slate-200 text-xs font-semibold text-slate-800">
                    Edit Files &amp; Reply (Moves to PENDING)
                  </div>
                  <div className="p-3 sm:p-4 space-y-3">
                    <TextArea
                      rows={3}
                      value={commentText}
                      disabled={Boolean(busyAction)}
                      maxLength={LIMITS.maxIssueMessage}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder="Confirm you fixed the issue or summarize the edits made to the documents/AI modifications..."
                    />
                    <Button
                      type="primary"
                      icon={<Send className="h-4 w-4" aria-hidden="true" />}
                      loading={busyAction === 'agent-changes'}
                      disabled={!commentText.trim() || Boolean(busyAction) || !onReplyAgentChanges}
                      onClick={async () => {
                        if (!onReplyAgentChanges) return;
                        const ok = await runAction(
                          'agent-changes',
                          () =>
                            onReplyAgentChanges(
                              job.id,
                              commentText,
                              editableDocs,
                              editableAiMods,
                            ),
                          'Reply & edits saved — sent to User (status moved to PENDING)',
                        );
                        if (ok) setCommentText('');
                      }}
                      className="h-9 px-4"
                    >
                      Edit files &amp; reply
                    </Button>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-300 bg-white overflow-hidden">
                  <div className="px-4 py-2 bg-[#F8FAFC] border-b border-slate-200 text-xs font-semibold text-slate-800">
                    Ask Another Question (Moves to PENDING)
                  </div>
                  <div className="p-3 sm:p-4 space-y-3">
                    <TextArea
                      rows={3}
                      value={agentQuestionText}
                      disabled={Boolean(busyAction)}
                      maxLength={LIMITS.maxIssueMessage}
                      onChange={(e) => setAgentQuestionText(e.target.value)}
                      placeholder="Ask the user for clarification or missing details..."
                    />
                    <Button
                      icon={<HelpCircle className="h-4 w-4" aria-hidden="true" />}
                      loading={busyAction === 'agent-question'}
                      disabled={
                        !agentQuestionText.trim() || Boolean(busyAction) || !onAskAgentQuestion
                      }
                      onClick={async () => {
                        if (!onAskAgentQuestion) return;
                        const ok = await runAction(
                          'agent-question',
                          () => onAskAgentQuestion(job.id, agentQuestionText),
                          'Question sent to User — status moved to PENDING',
                        );
                        if (ok) setAgentQuestionText('');
                      }}
                      className="h-9 px-4"
                    >
                      Ask another question
                    </Button>
                  </div>
                </div>
              </div>

              {agentCanResolve && onResolveIssue && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-orange-200 bg-orange-50/40 px-4 py-3">
                  <span className="text-xs text-orange-900">
                    User replied to this Agent issue — if everything looks good, you can resolve it
                    now to move the job back to Approved / Queue.
                  </span>
                  <Button
                    type="primary"
                    icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                    loading={busyAction === 'resolve-agent'}
                    disabled={Boolean(busyAction)}
                    onClick={() =>
                      void runAction(
                        'resolve-agent',
                        () => onResolveIssue(job.id, 'agent'),
                        'Agent issue marked as Resolved — moved automatically to Approved / Queue as QUEUED',
                      )
                    }
                    className="h-9 px-4 bg-orange-600 hover:!bg-orange-700 border-orange-600 whitespace-nowrap"
                  >
                    Mark as Resolved
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Attached Documents (Editable by Agent during PROCESSING / WORKING) */}
        <section className="space-y-4 pt-7 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900 m-0">
              Attached Documents
            </h2>
            <div className="flex items-center gap-3">
              <span className="font-mono-num text-xs text-slate-500">
                {(canAgentEditDocs ? editableDocs : job.documents).length}{' '}
                {(canAgentEditDocs ? editableDocs : job.documents).length === 1
                  ? 'document'
                  : 'documents'}
              </span>
              {canAgentEditDocs && (
                <Button
                  size="small"
                  icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={handleAddEditableDoc}
                  disabled={editableDocs.length >= LIMITS.maxDocumentsPerJob}
                  className="h-8 px-3"
                >
                  Add Document
                </Button>
              )}
            </div>
          </div>

          {canAgentEditDocs ? (
            <div className="space-y-4">
              {editableDocs.length === 0 ? (
                <div className="border border-slate-200 rounded-lg p-5 text-sm text-slate-500 bg-[#F8FAFC]">
                  No documents attached yet. Click &ldquo;Add Document&rdquo; to attach one.
                </div>
              ) : (
                editableDocs.map((doc, index) => (
                  <div
                    key={doc.id || `edoc-${index}`}
                    className="border border-slate-200 rounded-xl p-5 bg-[#F8FAFC] space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-600">
                        {DOCUMENT_CATEGORY_LABELS[doc.category]} · Document {index + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        {doc.overleafUrl && (
                          <a
                            href={doc.overleafUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center h-8 w-8 rounded-md text-slate-500 hover:text-indigo-700"
                            aria-label="Open document link"
                          >
                            <ExternalLink className="h-4 w-4" aria-hidden="true" />
                          </a>
                        )}
                        <Button
                          type="text"
                          size="small"
                          danger
                          aria-label="Remove document"
                          icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => handleRemoveEditableDoc(index)}
                          className="h-8 w-8"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Document Type
                        </label>
                        <Select
                          value={doc.category}
                          options={DOCUMENT_CATEGORY_OPTIONS}
                          onChange={(val) =>
                            handleUpdateEditableDoc(index, { category: val })
                          }
                          className="w-full"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Template Title
                        </label>
                        <Input
                          value={doc.title}
                          maxLength={LIMITS.maxTitle}
                          onChange={(e) =>
                            handleUpdateEditableDoc(index, { title: e.target.value })
                          }
                          placeholder="Document title"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Overleaf URL
                      </label>
                      <Input
                        value={doc.overleafUrl}
                        maxLength={LIMITS.maxUrl}
                        onChange={(e) =>
                          handleUpdateEditableDoc(index, { overleafUrl: e.target.value })
                        }
                        placeholder="https://www.overleaf.com/project/..."
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Description / Changes Made
                      </label>
                      <TextArea
                        rows={2}
                        maxLength={LIMITS.maxDocDescription}
                        value={doc.description}
                        onChange={(e) =>
                          handleUpdateEditableDoc(index, { description: e.target.value })
                        }
                        placeholder="Note exact edits made..."
                      />
                    </div>
                  </div>
                ))
              )}

              {onSaveDocuments && (
                <Button
                  type="primary"
                  loading={busyAction === 'save-docs'}
                  disabled={Boolean(busyAction)}
                  onClick={() =>
                    void runAction(
                      'save-docs',
                      () => onSaveDocuments(job.id, editableDocs, editableAiMods),
                      'Documents & AI modifications saved',
                    )
                  }
                >
                  Save Documents &amp; AI Edits
                </Button>
              )}
            </div>
          ) : job.documents.length === 0 ? (
            <div className="border border-slate-200 rounded-lg p-6 text-sm text-slate-500 bg-[#F8FAFC]">
              No Overleaf documents attached to this job yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
              {job.documents.map((doc) => {
                const Icon = getDocumentIcon(doc.category);
                return (
                  <div
                    key={doc.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <Icon className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-semibold text-slate-900 leading-snug">
                          {doc.title}
                        </div>
                        <div className="text-xs text-slate-500">
                          {DOCUMENT_CATEGORY_LABELS[doc.category]}
                        </div>
                        {doc.description && (
                          <p className="text-sm text-slate-600 m-0 pt-0.5 leading-relaxed whitespace-pre-line">
                            {doc.description}
                          </p>
                        )}
                        {doc.overleafUrl ? (
                          <a
                            href={doc.overleafUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block text-sm text-indigo-600 hover:text-indigo-800 hover:underline break-all pt-0.5"
                          >
                            {doc.overleafUrl}
                          </a>
                        ) : (
                          <span className="text-sm text-slate-400">No URL attached</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 pl-8 sm:pl-0">
                      <Button
                        size="small"
                        icon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => void handleCopyLink(doc.overleafUrl, doc.title)}
                        disabled={!doc.overleafUrl}
                        className="h-9 px-3"
                      >
                        Copy
                      </Button>
                      {doc.overleafUrl && (
                        <a
                          href={doc.overleafUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 h-9 px-3 text-sm font-medium rounded-md border border-slate-200 text-slate-700 hover:border-indigo-400 hover:text-indigo-700 transition-colors whitespace-nowrap"
                        >
                          <span>Open</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Agent: Push Employer Email Status Update (only after application is COMPLETED) */}
        {actor === 'agent' &&
          onPushUpdate &&
          job.status === 'COMPLETED' && (
            <section className="space-y-4 pt-7 border-t border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 m-0">
                    Send Employer Status Update to User
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5 mb-0">
                    Posts to the User&apos;s Updates section with server date and time.
                  </p>
                </div>
                <UpdateStatusText status={job.update.status} />
              </div>

              <Form
                form={updateForm}
                layout="vertical"
                initialValues={{
                  status: 'update',
                  headline: 'Confirmation mail received',
                  summary: 'Confirmation mail received.',
                }}
                onFinish={async (vals) => {
                  const ok = await runAction(
                    'push-update',
                    () => onPushUpdate(job.id, vals),
                    'Employer update pushed to User Updates',
                  );
                  if (ok) {
                    updateForm.resetFields();
                    updateForm.setFieldsValue({
                      status: 'update',
                      headline: 'Confirmation mail received',
                      summary: 'Confirmation mail received.',
                    });
                  }
                }}
                requiredMark={false}
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Form.Item label="Update Status" name="status" rules={[{ required: true }]}>
                    <Select
                      options={[
                        { value: 'update', label: 'Confirmation' },
                        { value: 'interview', label: 'Interview' },
                        { value: 'rejected', label: 'Rejected' },
                      ]}
                      onChange={(nextStatus: Exclude<UpdateStatus, 'waiting'>) => {
                        const curHeadline = (updateForm.getFieldValue('headline') as string) || '';
                        const curSummary = (updateForm.getFieldValue('summary') as string) || '';
                        if (nextStatus === 'update') {
                          updateForm.setFieldsValue({
                            headline: curHeadline.trim() || 'Confirmation mail received',
                            summary: curSummary.trim() || 'Confirmation mail received.',
                          });
                        } else {
                          updateForm.setFieldsValue({
                            headline:
                              curHeadline.trim() === 'Confirmation mail received'
                                ? ''
                                : curHeadline,
                            summary:
                              curSummary.trim() === 'Confirmation mail received.'
                                ? ''
                                : curSummary,
                          });
                        }
                      }}
                    />
                  </Form.Item>
                  <Form.Item
                    label="Headline"
                    name="headline"
                    rules={[
                      { required: true, message: 'Enter a short headline' },
                      { max: LIMITS.maxUpdateHeadline },
                    ]}
                    className="sm:col-span-2"
                  >
                    <Input
                      maxLength={LIMITS.maxUpdateHeadline}
                      placeholder="e.g. Confirmation mail received"
                    />
                  </Form.Item>
                </div>
                <Form.Item
                  label="Email Summary"
                  name="summary"
                  rules={[
                    { required: true, message: 'Enter the parsed message summary' },
                    { max: LIMITS.maxUpdateSummary },
                  ]}
                >
                  <TextArea
                    rows={3}
                    maxLength={LIMITS.maxUpdateSummary}
                    placeholder="e.g. Confirmation mail received from the company..."
                  />
                </Form.Item>
                <Button
                  type="primary"
                  htmlType="submit"
                  loading={busyAction === 'push-update'}
                  disabled={Boolean(busyAction)}
                  icon={<Send className="h-4 w-4" aria-hidden="true" />}
                  className="h-10 px-5"
                >
                  Push Update to User
                </Button>
              </Form>
            </section>
          )}
      </article>
    </div>
  );
}
