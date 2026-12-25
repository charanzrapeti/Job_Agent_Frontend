import { useEffect, useState } from 'react';
import { App, Button, Input, Popconfirm } from 'antd';
import { ArrowLeft, Check, Copy, ExternalLink } from 'lucide-react';
import { DOCUMENT_CATEGORY_LABELS } from '../store/seedData';
import type { JobRecord } from '../types';
import { getDocumentIcon } from './MyDocumentsView';
import {
  formatSerial,
  formatShortDate,
  formatTimestamp,
  QueueStatusText,
  UpdateStatusText,
} from './StatusIndicator';

const { TextArea } = Input;

interface JobDetailViewProps {
  job: JobRecord;
  onBack: () => void;
  onSaveHumanInputs: (id: string, value: string) => void;
  onApprove: (id: string, humanInputs: string) => void;
  onReject: (id: string) => void;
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
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    setDraftInputs(job.humanInputs);
  }, [job.id, job.humanInputs]);

  const handleInputsChange = (value: string) => {
    setDraftInputs(value);
    onSaveHumanInputs(job.id, value);
    setJustSaved(true);
  };

  useEffect(() => {
    if (!justSaved) return;
    const timer = window.setTimeout(() => setJustSaved(false), 1800);
    return () => window.clearTimeout(timer);
  }, [justSaved, draftInputs]);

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

  const isFiltered = job.stage === 'filtered';

  return (
    <div className="min-h-[calc(100vh-60px)] bg-white flex flex-col">
      {/* Top sticky utility bar inside full-screen detail view */}
      <div className="sticky top-[60px] z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-10 h-14 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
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

      {/* Centered comfortable reading column */}
      <article className="flex-1 w-full max-w-[820px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-9">
        {/* 1. Job Title */}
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
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-xs">Posted {formatShortDate(job.postedDate)}</span>
          </div>
        </section>

        {/* Queued / Update summary context if already approved */}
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

        {/* 2. Job Description */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-slate-900 m-0">
            Job Description
          </h2>
          <div className="text-[15px] leading-relaxed text-slate-700 whitespace-pre-line">
            {job.description || 'No job description provided yet.'}
          </div>
        </section>

        {/* 3. AI Modifications */}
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

        {/* 4. Human Inputs */}
        <section className="space-y-3 pt-7 border-t border-slate-200">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="human-inputs-textarea"
              className="font-display text-base font-semibold text-slate-900"
            >
              Human Inputs
            </label>
            <span className="text-xs text-slate-500 inline-flex items-center gap-1">
              {justSaved ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  <span className="text-emerald-700">Synced</span>
                </>
              ) : (
                <span>Auto-synced live</span>
              )}
            </span>
          </div>
          <p className="text-sm text-slate-500 m-0">
            Add instructions on how the CV or motivation letter should be adjusted before the agent
            runs the application.
          </p>
          <TextArea
            id="human-inputs-textarea"
            value={draftInputs}
            onChange={(e) => handleInputsChange(e.target.value)}
            placeholder="Write your feedback, tone adjustments, or details you want emphasized..."
            rows={5}
            style={{ fontSize: 15, lineHeight: 1.6 }}
          />
        </section>

        {/* 5. Attached Documents (Structured list matching My Documents fields) */}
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
                        onClick={() => handleCopyLink(doc.overleafUrl, doc.title)}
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

        {/* 6. Bottom Actions — Reject & Approve */}
        <section className="pt-7 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {isFiltered ? (
            <>
              <p className="text-sm text-slate-600 m-0">
                Approve sends this role to your <strong>Queue</strong> and the agent&apos;s{' '}
                <strong>Pending Actions</strong>. Reject removes it for both portals.
              </p>
              <div className="flex items-center gap-3 shrink-0">
                <Popconfirm
                  title="Reject and delete this job?"
                  description="This removes the job from Filtered Jobs and from the Agent portal."
                  okText="Reject & Delete"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => onReject(job.id)}
                >
                  <Button danger size="large" className="h-11 px-6 whitespace-nowrap">
                    Reject
                  </Button>
                </Popconfirm>
                <Button
                  type="primary"
                  size="large"
                  onClick={() => onApprove(job.id, draftInputs)}
                  className="h-11 px-8 whitespace-nowrap"
                >
                  Approve
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-slate-600 m-0">
                This job is already in the Queue. Changes to your Human Inputs sync to the agent
                automatically.
              </p>
              <Button size="large" onClick={onBack} className="h-11 px-6 whitespace-nowrap shrink-0">
                Return to Jobs
              </Button>
            </>
          )}
        </section>
      </article>
    </div>
  );
}
