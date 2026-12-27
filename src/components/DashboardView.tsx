import { useMemo, useState } from 'react';
import { Empty } from 'antd';
import {
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  FileSearch,
  Layers,
  MessageSquareWarning,
  XCircle,
} from 'lucide-react';
import type { JobRecord, UserJobsTab, UserPage } from '../types';
import { formatSerial, formatShortDate, getJobTabForStatus } from './StatusIndicator';

interface DashboardViewProps {
  jobs: JobRecord[];
  onNavigateJobs: (tab: UserJobsTab) => void;
  onNavigateUpdates: () => void;
  onOpenJob: (jobId: string) => void;
  onNavigatePage?: (page: UserPage) => void;
}

interface DonutSegment {
  key: string;
  label: string;
  count: number;
  color: string;
  bgClass: string;
  textClass: string;
}

function pct(part: number, total: number): string {
  if (total <= 0) return '0%';
  const raw = (part / total) * 100;
  return raw > 0 && raw < 1 ? '<1%' : `${Math.round(raw)}%`;
}

export function DashboardView({
  jobs,
  onNavigateJobs,
  onNavigateUpdates,
  onOpenJob,
}: DashboardViewProps) {
  const [hoveredSegment, setHoveredSegment] = useState<string | null>(null);
  const [hoveredBar, setHoveredBar] = useState<string | null>(null);

  const stats = useMemo(() => {
    const total = jobs.length;
    const filtered = jobs.filter((j) => j.status === 'FILTERED').length;
    const queued = jobs.filter((j) => j.status === 'QUEUED' || j.status === 'RESOLVED').length;
    const processing = jobs.filter((j) => j.status === 'PROCESSING').length;
    const approvedQueue = queued + processing;
    const openIssues = jobs.filter((j) => getJobTabForStatus(j.status) === 'issues').length;
    const appliedJobs = jobs.filter((j) => j.status === 'COMPLETED');
    const applied = appliedJobs.length;
    const rejectedPreApply = jobs.filter((j) => j.status === 'REJECTED').length;
    const aborted = jobs.filter((j) => j.status === 'ABORTED').length;

    const interviews = jobs.filter((j) => j.update.status === 'interview').length;
    const employerRejected = jobs.filter((j) => j.update.status === 'rejected').length;
    const employerUpdates = jobs.filter((j) => j.update.status === 'update').length;
    const awaitingApplied = appliedJobs.filter((j) => j.update.status === 'waiting').length;
    const totalRejected = employerRejected + rejectedPreApply;

    const interviewJobs = jobs
      .filter((j) => j.update.status === 'interview')
      .sort(
        (a, b) =>
          new Date(b.update.updatedAt || b.updatedAt).getTime() -
          new Date(a.update.updatedAt || a.updatedAt).getTime(),
      )
      .slice(0, 4);

    const recentApplied = [...appliedJobs]
      .sort(
        (a, b) =>
          new Date(b.completedAt || b.processedAt || b.updatedAt).getTime() -
          new Date(a.completedAt || a.processedAt || a.updatedAt).getTime(),
      )
      .slice(0, 4);

    const outcomeBase = Math.max(
      applied,
      interviews + employerRejected + employerUpdates,
    );

    const donutSegments: DonutSegment[] = [
      {
        key: 'interview',
        label: 'Interview',
        count: interviews,
        color: '#059669',
        bgClass: 'bg-emerald-600',
        textClass: 'text-emerald-700',
      },
      {
        key: 'update',
        label: 'New Update',
        count: employerUpdates,
        color: '#4f46e5',
        bgClass: 'bg-indigo-600',
        textClass: 'text-indigo-700',
      },
      {
        key: 'waiting',
        label: 'Awaiting Reply',
        count: awaitingApplied,
        color: '#94a3b8',
        bgClass: 'bg-slate-400',
        textClass: 'text-slate-600',
      },
      {
        key: 'rejected',
        label: 'Rejected',
        count: employerRejected,
        color: '#dc2626',
        bgClass: 'bg-red-600',
        textClass: 'text-red-700',
      },
    ];

    const funnelRows = [
      {
        key: 'total',
        label: 'Total Tracked',
        count: total,
        barColor: 'bg-slate-700',
        textClass: 'text-slate-800',
        hint: 'All roles synced in workspace',
      },
      {
        key: 'filtered',
        label: 'Filtered',
        count: filtered,
        barColor: 'bg-slate-400',
        textClass: 'text-slate-700',
        hint: 'Waiting for your review',
      },
      {
        key: 'queue',
        label: 'Approved / Queue',
        count: approvedQueue,
        barColor: 'bg-indigo-600',
        textClass: 'text-indigo-700',
        hint: `${queued} queued · ${processing} processing`,
      },
      {
        key: 'issues',
        label: 'Open Issues',
        count: openIssues,
        barColor: 'bg-amber-500',
        textClass: 'text-amber-700',
        hint: 'Active review conversations',
      },
      {
        key: 'applied',
        label: 'Applied',
        count: applied,
        barColor: 'bg-blue-600',
        textClass: 'text-blue-700',
        hint: 'Completed & submitted',
      },
      {
        key: 'interview',
        label: 'Interviews',
        count: interviews,
        barColor: 'bg-emerald-600',
        textClass: 'text-emerald-700',
        hint: 'Interview stage updates',
      },
      {
        key: 'rejected',
        label: 'Rejected (Employer)',
        count: employerRejected,
        barColor: 'bg-red-600',
        textClass: 'text-red-700',
        hint: `${rejectedPreApply} skipped pre-apply · ${aborted} aborted`,
      },
    ];

    const pipelineBar = [
      { key: 'filtered', label: 'Filtered', count: filtered, color: 'bg-slate-400' },
      { key: 'queue', label: 'Queue', count: approvedQueue, color: 'bg-indigo-600' },
      { key: 'issues', label: 'Issues', count: openIssues, color: 'bg-amber-500' },
      { key: 'applied', label: 'Applied', count: applied, color: 'bg-emerald-600' },
      {
        key: 'closed',
        label: 'Closed / Skipped',
        count: rejectedPreApply + aborted,
        color: 'bg-red-500',
      },
    ];

    return {
      total,
      filtered,
      queued,
      processing,
      approvedQueue,
      openIssues,
      applied,
      rejectedPreApply,
      aborted,
      interviews,
      employerRejected,
      employerUpdates,
      awaitingApplied,
      totalRejected,
      interviewJobs,
      recentApplied,
      outcomeBase,
      donutSegments,
      funnelRows,
      pipelineBar,
    };
  }, [jobs]);

  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const donutTotal = stats.donutSegments.reduce((sum, s) => sum + s.count, 0);
  const activeSegment = hoveredSegment
    ? stats.donutSegments.find((s) => s.key === hoveredSegment) || null
    : null;

  let runningOffset = 0;
  const renderedArcs = stats.donutSegments
    .filter((s) => s.count > 0 && donutTotal > 0)
    .map((s) => {
      const length = (s.count / donutTotal) * circumference;
      const offset = -runningOffset;
      runningOffset += length;
      return { ...s, length, offset };
    });

  const maxFunnel = Math.max(1, ...stats.funnelRows.map((r) => r.count));

  if (stats.total === 0) {
    return (
      <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-7 sm:py-8 space-y-5">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 m-0">
            Dashboard
          </h1>
          <p className="text-sm text-slate-500 mt-1 mb-0">
            Live overview of filtered jobs, submitted applications, interviews, and rejections.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
          <Empty
            description="No jobs tracked yet. Once jobs are added, your dashboard metrics and charts will appear here."
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-7 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 m-0">
            Dashboard
          </h1>
          <p className="text-sm text-slate-500 mt-1 mb-0">
            Overview of {stats.total} tracked {stats.total === 1 ? 'job' : 'jobs'} across your
            application pipeline.
          </p>
        </div>
        <div className="font-mono-num text-xs text-slate-500 flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <span>
            {stats.applied} applied · {stats.interviews} {stats.interviews === 1 ? 'interview' : 'interviews'}
          </span>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigateJobs('filtered')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 sm:p-5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span>Filtered</span>
            <FileSearch className="h-4 w-4 text-slate-400 group-hover:text-slate-600" aria-hidden="true" />
          </div>
          <div className="font-mono-num text-3xl font-semibold text-slate-900 mt-2">
            {stats.filtered}
          </div>
          <div className="text-xs text-slate-500 mt-1 flex items-center justify-between">
            <span>{pct(stats.filtered, stats.total)} of tracked</span>
            <ArrowRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-slate-500" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateJobs('completed')}
          className="text-left bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 sm:p-5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-blue-700">
            <span>Applied</span>
            <CheckCircle2 className="h-4 w-4 text-blue-600" aria-hidden="true" />
          </div>
          <div className="font-mono-num text-3xl font-semibold text-slate-900 mt-2">
            {stats.applied}
          </div>
          <div className="text-xs text-slate-500 mt-1 flex items-center justify-between">
            <span>{pct(stats.applied, stats.total)} submitted</span>
            <ArrowRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-blue-600" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={onNavigateUpdates}
          className="text-left bg-emerald-50/60 border border-emerald-200 hover:border-emerald-400 rounded-xl p-4 sm:p-5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-emerald-800">
            <span>Interviews</span>
            <CalendarCheck2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          </div>
          <div className="font-mono-num text-3xl font-semibold text-emerald-900 mt-2">
            {stats.interviews}
          </div>
          <div className="text-xs text-emerald-800/80 mt-1 flex items-center justify-between">
            <span>{pct(stats.interviews, stats.applied || stats.outcomeBase)} of applied</span>
            <ArrowRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-emerald-700" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={onNavigateUpdates}
          className="text-left bg-red-50/50 border border-red-200 hover:border-red-300 rounded-xl p-4 sm:p-5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-red-700">
            <span>Rejected</span>
            <XCircle className="h-4 w-4 text-red-600" aria-hidden="true" />
          </div>
          <div className="font-mono-num text-3xl font-semibold text-red-800 mt-2">
            {stats.employerRejected}
          </div>
          <div className="text-xs text-red-700/80 mt-1 flex items-center justify-between">
            <span>
              {stats.rejectedPreApply > 0
                ? `+${stats.rejectedPreApply} skipped pre-apply`
                : 'From employer updates'}
            </span>
            <ArrowRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-red-600" aria-hidden="true" />
          </div>
        </button>
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Horizontal Funnel Bar Chart */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 m-0">
                Application Funnel
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-0">
                Count of jobs at each stage from discovery to outcome.
              </p>
            </div>
            <span className="font-mono-num text-xs text-slate-400 shrink-0">
              Total {stats.total}
            </span>
          </div>

          <div className="space-y-3.5">
            {stats.funnelRows.map((row) => {
              const widthPct = row.count === 0 ? 0 : Math.max(4, (row.count / maxFunnel) * 100);
              const isHovered = hoveredBar === row.key;
              return (
                <div
                  key={row.key}
                  onMouseEnter={() => setHoveredBar(row.key)}
                  onMouseLeave={() => setHoveredBar(null)}
                  className="space-y-1.5"
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800">{row.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400 hidden sm:inline">
                        {isHovered ? row.hint : pct(row.count, stats.total)}
                      </span>
                      <span className={`font-mono-num font-semibold ${row.textClass}`}>
                        {row.count}
                      </span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    {widthPct > 0 && (
                      <div
                        className={`h-full rounded-full dashboard-bar transition-opacity ${row.barColor} ${
                          hoveredBar && !isHovered ? 'opacity-50' : 'opacity-100'
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Application Outcomes Donut Chart */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 m-0">
              Application Outcomes
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-0">
              Status breakdown of your applied roles and employer responses.
            </p>
          </div>

          <div className="flex flex-col items-center gap-5">
            <div className="relative h-[160px] w-[160px]">
              <svg
                viewBox="0 0 160 160"
                className="h-full w-full -rotate-90"
                role="img"
                aria-label="Donut chart showing application outcomes"
              >
                <circle
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke="#f1f5f9"
                  strokeWidth="20"
                />
                {renderedArcs.map((arc) => {
                  const isActive = hoveredSegment === arc.key;
                  const dimmed = hoveredSegment !== null && !isActive;
                  return (
                    <circle
                      key={arc.key}
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke={arc.color}
                      strokeWidth={isActive ? 24 : 20}
                      strokeDasharray={`${arc.length} ${circumference}`}
                      strokeDashoffset={arc.offset}
                      strokeLinecap="butt"
                      onMouseEnter={() => setHoveredSegment(arc.key)}
                      onMouseLeave={() => setHoveredSegment(null)}
                      className="transition-all duration-200 cursor-pointer"
                      style={{ opacity: dimmed ? 0.35 : 1 }}
                    />
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
                <span className="font-mono-num text-2xl font-semibold text-slate-900">
                  {activeSegment ? activeSegment.count : donutTotal}
                </span>
                <span className="text-[11px] font-medium text-slate-500 leading-tight mt-0.5">
                  {activeSegment ? activeSegment.label : 'Tracked Outcomes'}
                </span>
              </div>
            </div>

            <div className="w-full space-y-2">
              {stats.donutSegments.map((seg) => {
                const isActive = hoveredSegment === seg.key;
                return (
                  <div
                    key={seg.key}
                    onMouseEnter={() => setHoveredSegment(seg.key)}
                    onMouseLeave={() => setHoveredSegment(null)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-default ${
                      isActive ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 text-slate-700 font-medium">
                      <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${seg.bgClass}`} />
                      <span>{seg.label}</span>
                    </span>
                    <span className="font-mono-num flex items-center gap-2">
                      <span className="text-slate-400">{pct(seg.count, donutTotal)}</span>
                      <span className={`font-semibold w-5 text-right ${seg.textClass}`}>
                        {seg.count}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Stacked Pipeline Distribution */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 m-0">
              Current Workspace Split
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-0">
              Where every tracked role sits right now across tabs and closed states.
            </p>
          </div>
          {stats.openIssues > 0 && (
            <button
              type="button"
              onClick={() => onNavigateJobs('issues')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 hover:text-amber-900 cursor-pointer"
            >
              <MessageSquareWarning className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {stats.openIssues} active {stats.openIssues === 1 ? 'issue' : 'issues'}
              </span>
            </button>
          )}
        </div>

        <div className="h-4 w-full rounded-lg bg-slate-100 overflow-hidden flex">
          {stats.pipelineBar
            .filter((seg) => seg.count > 0)
            .map((seg) => (
              <div
                key={seg.key}
                title={`${seg.label}: ${seg.count} (${pct(seg.count, stats.total)})`}
                className={`h-full ${seg.color} transition-all duration-300`}
                style={{ width: `${(seg.count / stats.total) * 100}%` }}
              />
            ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
          {stats.pipelineBar.map((seg) => (
            <div key={seg.key} className="space-y-0.5">
              <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <span className={`h-2 w-2 rounded-full shrink-0 ${seg.color}`} />
                <span>{seg.label}</span>
              </div>
              <div className="font-mono-num text-sm font-semibold text-slate-900">
                {seg.count}{' '}
                <span className="text-xs font-normal text-slate-400">
                  ({pct(seg.count, stats.total)})
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Bottom Highlights: Upcoming Interviews + Recently Applied */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        <section className="bg-white border border-emerald-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-emerald-50/70 border-b border-emerald-200/80 flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-emerald-900 m-0 inline-flex items-center gap-2">
              <CalendarCheck2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>Interview Pipeline</span>
            </h2>
            <button
              type="button"
              onClick={onNavigateUpdates}
              className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
            >
              View updates
            </button>
          </div>
          {stats.interviewJobs.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-slate-500">
              No interview updates yet. Once an employer invites you, it will be pinned here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.interviewJobs.map((job) => (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => onOpenJob(job.id)}
                  className="w-full text-left px-5 py-3.5 hover:bg-emerald-50/40 transition-colors cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{job.title}</div>
                    <div className="text-xs text-emerald-800/80 truncate mt-0.5">
                      {job.company} · {job.update.headline}
                    </div>
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-500 shrink-0">
                    {formatShortDate(job.update.updatedAt || job.updatedAt)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-slate-900 m-0 inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>Recently Applied</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigateJobs('completed')}
              className="text-xs font-medium text-indigo-700 hover:underline cursor-pointer"
            >
              View completed
            </button>
          </div>
          {stats.recentApplied.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-slate-500">
              No completed applications yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.recentApplied.map((job) => (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => onOpenJob(job.id)}
                  className="w-full text-left px-5 py-3.5 hover:bg-slate-50 transition-colors cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span className="font-mono-num text-xs text-slate-400 shrink-0">
                      {formatSerial(job.serialNumber)}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{job.title}</div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">{job.company}</div>
                    </div>
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-500 shrink-0">
                    {formatShortDate(job.completedAt || job.processedAt || job.updatedAt)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
