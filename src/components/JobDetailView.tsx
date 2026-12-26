import { useEffect, useRef, useState } from 'react';
import { App, Button, Input, Popconfirm } from 'antd';
import { ArrowLeft, Check, Copy, ExternalLink } from 'lucide-react';
import { DOCUMENT_CATEGORY_LABELS } from '../store/seedData';
import { LIMITS } from '../firebase/validators';
import type { JobRecord } from '../types';
import { getDocumentIcon } from './MyDocumentsView';
import {
  formatPostedLabel,
  formatSerial,
  formatTimestamp,
  QueueStatusText,
  UpdateStatusText,
} from './StatusIndicator';

const { TextArea } = Input;

interface JobDetailViewProps {
  job: JobRecord;
  onBack: () => void;
  onSaveHumanInputs: (id: string, value: string) => Promise<boolean>;
  onApprove: (id: string, humanInputs: string) => Promise<void>;
  onReject: (id: string) => Promise<void>;
}

export function JobDetailView({
  job,
  onBack,
  onSaveHumanInputs,
  onApprove,
  onReject,
}: JobDetailViewProps) {
  const { message } = App.useApp();
  const [draftInputs, setDraftInputs] = useState(job.humanInputs);
  const [saveState, setSaveState] = useState<'idle' | 'dirty' | 'saving' | 'saved'>('idle');
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const lastSavedRef = useRef(job.humanInputs);
  const debounceTimerRef = useRef<number | null>(null);

  // Sync remote changes only when user isn't actively editing unsaved text
  useEffect(() => {
    if (draftInputs === lastSavedRef.current) {
      setDraftInputs(job.humanInputs);
      lastSavedRef.current = job.humanInputs;
    }
  }, [job.id, job.humanInputs, draftInputs]);

  // Reset editor when navigating to a different job
  useEffect(() => {
    setDraftInputs(job.humanInputs);
    lastSavedRef.current = job.humanInputs;
    setSaveState('idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id]);

  const flushSave = async (value: string) => {
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const trimmed = value.trim().slice(0, LIMITS.maxHumanInputs);
    if (trimmed === lastSavedRef.current) {
      setSaveState('idle');
      return;
    }
    setSaveState('saving');
    const ok = await onSaveHumanInputs(job.id, trimmed);
    if (ok) {
      lastSavedRef.current = trimmed;
      setSaveState('saved');
    } else {
      setSaveState('dirty');
    }
  };

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleInputsChange = (value: string) => {
    setDraftInputs(value);
    setSaveState('dirty');
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
    }
    // Debounce writes (>= 1.2s) to protect daily Firestore write quota
    debounceTimerRef.current = window.setTimeout(() => {
      void flushSave(value);
    }, 1200);
  };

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

  const handleApproveClick = async () => {
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setApproving(true);
    try {
      await onApprove(job.id, draftInputs);
    } finally {
      setApproving(false);
    }
  };

  const handleRejectClick = async () => {
    setRejecting(true);
    try {
      await onReject(job.id);
    } finally {
      setRejecting(false);
    }
  };

  const isFiltered = job.stage === 'filtered';

  return (
    <div className="min-h-[calc(100vh-60px)] bg-white flex flex-col">
      <div className="sticky top-[60px] z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-10 h-14 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => {
            void flushSave(draftInputs);
            onBack();
          }}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0 py-2"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{isFiltered ? 'Back to Filtered Jobs' : 'Back to Jobs'}</span>
        </button>

        <div className="flex items-center gap-4 shrink-0">
          <span className="font-mono-num text-xs text-slate-500 whitespace-nowrap">
            #{formatSerial(job.serialNumber)}
          </span>
          {!isFiltered && <QueueStatusText status={job.queueStatus} />}
        </div>
      </div>

      <article className="flex-1 w-full max-w-[820px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-9">
        <section className="space-y-2.5 pb-6 border-b border-slate-200">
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
        </section>

        {!isFiltered && (
          <section className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-slate-500">Queue Status</span>
                <QueueStatusText status={job.queueStatus} />
              </div>
              {job.approvedAt && (
                <span className="font-mono-num text-xs text-slate-500">
                  Approved {formatTimestamp(job.approvedAt)}
                </span>
              )}
            </div>
            {job.update.status !== 'waiting' && (
              <div className="pt-3 border-t border-slate-200 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <UpdateStatusText status={job.update.status} />
                  <span className="font-mono-num text-xs text-slate-500">
                    {formatTimestamp(job.update.updatedAt)}
                  </span>
                </div>
                <p className="text-sm font-medium text-slate-900 m-0">{job.update.headline}</p>
                <p className="text-sm text-slate-600 m-0 leading-relaxed">{job.update.summary}</p>
              </div>
            )}
          </section>
        )}

        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-slate-900 m-0">
            Job Description
          </h2>
          <div className="text-[15px] leading-relaxed text-slate-700 whitespace-pre-line">
            {job.description || 'No job description provided yet.'}
          </div>
        </section>

        <section className="space-y-3 pt-7 border-t border-slate-200">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900 m-0">
              AI Modifications
            </h2>
            <span className="text-xs text-slate-500">Prepared by agent</span>
          </div>
          <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-5 text-[14.5px] leading-relaxed text-slate-700 whitespace-pre-line">
            {job.aiModifications || 'The AI agent has not listed modifications for this job yet.'}
          </div>
        </section>

        <section className="space-y-3 pt-7 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="human-inputs-textarea"
              className="font-display text-base font-semibold text-slate-900"
            >
              Human Inputs
            </label>
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500 inline-flex items-center gap-1">
                {saveState === 'saving' ? (
                  <span>Saving to Firestore...</span>
                ) : saveState === 'saved' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    <span className="text-emerald-700">Synced</span>
                  </>
                ) : saveState === 'dirty' ? (
                  <span>Unsaved changes</span>
                ) : (
                  <span>Saved in Firestore</span>
                )}
              </span>
              {saveState === 'dirty' && (
                <Button
                  size="small"
                  onClick={() => void flushSave(draftInputs)}
                  className="h-7 px-2.5 text-xs"
                >
                  Save now
                </Button>
              )}
            </div>
          </div>
          <p className="text-sm text-slate-500 m-0">
            Add instructions on how the CV or motivation letter should be adjusted before the agent
            runs the application.
          </p>
          <TextArea
            id="human-inputs-textarea"
            value={draftInputs}
            maxLength={LIMITS.maxHumanInputs}
            onChange={(e) => handleInputsChange(e.target.value)}
            onBlur={() => void flushSave(draftInputs)}
            placeholder="Write your feedback, tone adjustments, or details you want emphasized..."
            rows={5}
            style={{ fontSize: 15, lineHeight: 1.6 }}
          />
        </section>

        <section className="space-y-4 pt-7 border-t border-slate-200">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900 m-0">
              Attached Documents
            </h2>
            <span className="font-mono-num text-xs text-slate-500">
              {job.documents.length} {job.documents.length === 1 ? 'document' : 'documents'}
            </span>
          </div>

          {job.documents.length === 0 ? (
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

        <section className="pt-7 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {isFiltered ? (
            <>
              <p className="text-sm text-slate-600 m-0">
                Approve sends this role to your <strong>Queue</strong> and the agent&apos;s{' '}
                <strong>Pending Actions</strong>. Reject deletes it for both portals.
              </p>
              <div className="flex items-center gap-3 shrink-0">
                <Popconfirm
                  title="Reject and delete this job?"
                  description="This removes the job from Filtered Jobs and from the Agent portal."
                  okText="Reject & Delete"
                  okButtonProps={{ danger: true, loading: rejecting }}
                  onConfirm={() => void handleRejectClick()}
                >
                  <Button danger size="large" loading={rejecting} className="h-11 px-6 whitespace-nowrap">
                    Reject
                  </Button>
                </Popconfirm>
                <Button
                  type="primary"
                  size="large"
                  loading={approving}
                  onClick={() => void handleApproveClick()}
                  className="h-11 px-8 whitespace-nowrap"
                >
                  Approve
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-slate-600 m-0">
                This job is already in the Queue. Changes to your Human Inputs sync to the agent in
                real time.
              </p>
              <Button
                size="large"
                onClick={() => {
                  void flushSave(draftInputs);
                  onBack();
                }}
                className="h-11 px-6 whitespace-nowrap shrink-0"
              >
                Return to Jobs
              </Button>
            </>
          )}
        </section>
      </article>
    </div>
  );
}
