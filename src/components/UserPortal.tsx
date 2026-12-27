import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Drawer,
  Empty,
  Popconfirm,
  Spin,
  Table,
  Tabs,
} from 'antd';
import type { TableColumnsType } from 'antd';
import {
  ArrowLeftRight,
  Bell,
  BellRing,
  Bot,
  Briefcase,
  ChevronRight,
  Database,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Trash2,
  UserCog,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type { JobRecord, JobStatus, UserJobsTab, UserPage } from '../types';
import {
  formatSerial,
  formatTimestamp,
  getJobTabForStatus,
  IssueRaiserBadge,
  JOB_TAB_LABELS,
  JobStatusText,
  UpdateStatusText,
} from './StatusIndicator';
import { DashboardView } from './DashboardView';
import { JobDetailView } from './JobDetailView';
import { MyDocumentsView } from './MyDocumentsView';
import { PreferencesView } from './PreferencesView';

const TAB_ORDER: UserJobsTab[] = ['filtered', 'queue', 'issues', 'completed'];

export function UserPortal() {
  const {
    user,
    jobs,
    dataLoading,
    cloudError,
    sampleSeeded,
    agentConnected,
    agentLabel,
    agentLastSeenAt,
    exitPortal,
    signOutAccount,
    approveJob,
    rejectJob,
    giveJobFeedback,
    replyUserIssue,
    resolveJobIssue,
    abortJobIssue,
    markJobIssueSeen,
    simulateRandomUpdate,
    markUpdateRead,
    markAllUpdatesRead,
    markJobUpdateRejected,
    deleteJobUpdate,
    loadSampleData,
  } = useAppStore();
  const { notification, message } = App.useApp();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activePage, setActivePage] = useState<UserPage>('jobs');
  const [activeTab, setActiveTab] = useState<UserJobsTab>('filtered');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [queueFilter, setQueueFilter] = useState<'all' | 'QUEUED' | 'PROCESSING'>('all');
  const [expandedUpdateId, setExpandedUpdateId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const seenUpdateTimestamps = useRef<Record<string, string | null>>({});
  const seenJobWorkflowState = useRef<
    Record<string, { status: JobStatus; lastAgentMsgAt: string | null }>
  >({});
  const workflowInitRef = useRef(false);

  useEffect(() => {
    if (!dataLoading && selectedJobId && !jobs.some((j) => j.id === selectedJobId)) {
      setSelectedJobId(null);
      message.info('This job was removed from Firestore.');
    }
  }, [dataLoading, jobs, selectedJobId, message]);

  // Real-time notifications for employer email updates
  useEffect(() => {
    if (dataLoading) return;
    const prevMap = seenUpdateTimestamps.current;
    const isInitialLoad = Object.keys(prevMap).length === 0;

    for (const job of jobs) {
      const nextTs = job.update.updatedAt;
      const prevTs = prevMap[job.id];
      if (!isInitialLoad && nextTs && nextTs !== prevTs && job.update.status !== 'waiting') {
        const notifType =
          job.update.status === 'rejected'
            ? 'error'
            : job.update.status === 'interview'
              ? 'success'
              : 'info';

        notification[notifType]({
          title: job.update.headline,
          description: `${job.title} — ${job.company}`,
          placement: 'topRight',
          duration: 5,
          onClick: () => {
            setSelectedJobId(null);
            setActivePage('updates');
            setExpandedUpdateId(job.id);
            void markUpdateRead(job.id);
          },
        });
      }
      prevMap[job.id] = nextTs;
    }
  }, [dataLoading, jobs, notification, markUpdateRead]);

  // Real-time notifications for Agent issue events (ISSUE, WORKING->PENDING, Agent RESOLVED->QUEUED)
  useEffect(() => {
    if (dataLoading) return;
    if (!workflowInitRef.current) {
      const init: Record<string, { status: JobStatus; lastAgentMsgAt: string | null }> = {};
      for (const job of jobs) {
        init[job.id] = {
          status: job.status,
          lastAgentMsgAt: job.issue?.lastAgentMessageAt ?? null,
        };
      }
      seenJobWorkflowState.current = init;
      workflowInitRef.current = true;
      return;
    }

    const prevMap = seenJobWorkflowState.current;
    for (const job of jobs) {
      const prev = prevMap[job.id];
      const nextAgentTs = job.issue?.lastAgentMessageAt ?? null;
      if (prev) {
        const statusChanged = prev.status !== job.status;
        const newAgentMsg = Boolean(nextAgentTs && nextAgentTs !== prev.lastAgentMsgAt);
        if (job.status === 'ISSUE' && statusChanged) {
          notification.warning({
            title: `Agent raised an issue on #${formatSerial(job.serialNumber)}`,
            description: `${job.title} — status is now ISSUE`,
            placement: 'topRight',
            duration: 6,
            onClick: () => {
              setActivePage('jobs');
              setActiveTab('issues');
              setSelectedJobId(job.id);
            },
          });
        } else if (job.status === 'PENDING' && (newAgentMsg || prev.status === 'WORKING')) {
          notification.info({
            title: `Agent responded on #${formatSerial(job.serialNumber)}`,
            description: `${job.title} — awaiting your review or reply (PENDING)`,
            placement: 'topRight',
            duration: 6,
            onClick: () => {
              setActivePage('jobs');
              setActiveTab('issues');
              setSelectedJobId(job.id);
            },
          });
        } else if (
          job.status === 'QUEUED' &&
          prev.status === 'WORKING' &&
          job.issue?.issueType === 'agent'
        ) {
          notification.success({
            title: `Agent resolved issue on #${formatSerial(job.serialNumber)}`,
            description: `${job.title} — moved automatically to Approved / Queue (QUEUED)`,
            placement: 'topRight',
            duration: 6,
            onClick: () => {
              setActivePage('jobs');
              setActiveTab('queue');
              setSelectedJobId(job.id);
            },
          });
        } else if (job.status === 'COMPLETED' && prev.status === 'PROCESSING') {
          notification.success({
            title: `Application completed for #${formatSerial(job.serialNumber)}`,
            description: `${job.title} — moved to Completed`,
            placement: 'topRight',
            duration: 6,
            onClick: () => {
              setActivePage('jobs');
              setActiveTab('completed');
              setSelectedJobId(job.id);
            },
          });
        }
      }
      prevMap[job.id] = {
        status: job.status,
        lastAgentMsgAt: nextAgentTs,
      };
    }
  }, [dataLoading, jobs, notification]);

  const filteredJobs = useMemo(
    () =>
      jobs
        .filter((j) => getJobTabForStatus(j.status) === 'filtered')
        .sort((a, b) => a.serialNumber - b.serialNumber),
    [jobs],
  );

  const allQueuedJobs = useMemo(
    () =>
      jobs
        .filter((j) => getJobTabForStatus(j.status) === 'queue')
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'PROCESSING' ? -1 : 1;
          const ta = a.approvedAt ? new Date(a.approvedAt).getTime() : 0;
          const tb = b.approvedAt ? new Date(b.approvedAt).getTime() : 0;
          return tb - ta;
        }),
    [jobs],
  );

  const visibleQueuedJobs = useMemo(() => {
    if (queueFilter === 'all') return allQueuedJobs;
    return allQueuedJobs.filter((j) => j.status === queueFilter);
  }, [allQueuedJobs, queueFilter]);

  const issueJobs = useMemo(() => {
    const rank: Record<string, number> = {
      PENDING: 0,
      ISSUE: 1,
      WORKING: 2,
      CHANGES_REQUESTED: 3,
    };
    const latestActivityMs = (j: JobRecord): number => {
      const candidates = [
        j.updatedAt,
        j.issue?.lastAgentMessageAt,
        j.issue?.lastUserReplyAt,
        j.issue?.workingAt,
      ];
      let maxMs = 0;
      for (const iso of candidates) {
        if (!iso) continue;
        const ms = Date.parse(iso);
        if (Number.isFinite(ms) && ms > maxMs) maxMs = ms;
      }
      return maxMs;
    };
    return jobs
      .filter((j) => getJobTabForStatus(j.status) === 'issues')
      .sort((a, b) => {
        const ra = rank[a.status] ?? 9;
        const rb = rank[b.status] ?? 9;
        if (ra !== rb) return ra - rb;
        return latestActivityMs(b) - latestActivityMs(a);
      });
  }, [jobs]);

  const actionNeededIssuesCount = useMemo(
    () =>
      issueJobs.filter(
        (j) =>
          j.status === 'ISSUE' ||
          j.status === 'PENDING' ||
          Boolean(j.issue?.hasUnreadForUser),
      ).length,
    [issueJobs],
  );

  const completedJobs = useMemo(
    () =>
      jobs
        .filter((j) => getJobTabForStatus(j.status) === 'completed')
        .sort((a, b) => {
          const ta = new Date(a.completedAt || a.processedAt || a.updatedAt).getTime();
          const tb = new Date(b.completedAt || b.processedAt || b.updatedAt).getTime();
          return tb - ta;
        }),
    [jobs],
  );

  const updateRows = useMemo(() => {
    const rank: Record<string, number> = {
      interview: 0,
      update: 1,
      rejected: 2,
      waiting: 3,
    };
    return [...jobs].sort((a, b) => {
      const ra = rank[a.update.status] ?? 9;
      const rb = rank[b.update.status] ?? 9;
      if (ra !== rb) return ra - rb;
      const ta = a.update.updatedAt ? new Date(a.update.updatedAt).getTime() : 0;
      const tb = b.update.updatedAt ? new Date(b.update.updatedAt).getTime() : 0;
      if (ta !== tb) return tb - ta;
      return a.serialNumber - b.serialNumber;
    });
  }, [jobs]);

  const unreadUpdatesCount = useMemo(
    () => jobs.filter((j) => j.update.status !== 'waiting' && !j.update.read).length,
    [jobs],
  );

  const selectedJob = useMemo(
    () => (selectedJobId ? jobs.find((j) => j.id === selectedJobId) || null : null),
    [jobs, selectedJobId],
  );

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * 0.7) return;
    const currentIndex = TAB_ORDER.indexOf(activeTab);
    if (dx < 0 && currentIndex < TAB_ORDER.length - 1) {
      setActiveTab(TAB_ORDER[currentIndex + 1]);
    } else if (dx > 0 && currentIndex > 0) {
      setActiveTab(TAB_ORDER[currentIndex - 1]);
    }
  };

  const handleApprove = async (id: string, humanInputs: string): Promise<boolean> => {
    const ok = await approveJob(id, humanInputs);
    if (ok) {
      setSelectedJobId(null);
      setActiveTab('queue');
      setQueueFilter('all');
    }
    return ok;
  };

  const handleReject = async (id: string): Promise<boolean> => {
    const ok = await rejectJob(id);
    if (ok) {
      if (selectedJobId === id) {
        setSelectedJobId(null);
      }
    }
    return ok;
  };

  const handleSimulateUpdate = async () => {
    const updated = await simulateRandomUpdate();
    if (!updated) {
      message.info('No jobs available to update yet.');
      return;
    }
    setExpandedUpdateId(updated.id);
  };

  const handleLoadSamples = async () => {
    setSeeding(true);
    try {
      const ok = await loadSampleData();
      if (ok) message.success('Sample jobs and templates saved to Firestore');
    } finally {
      setSeeding(false);
    }
  };

  const filteredColumns: TableColumnsType<JobRecord> = [
    {
      title: '#',
      dataIndex: 'serialNumber',
      key: 'serialNumber',
      width: 68,
      render: (num: number) => (
        <span className="font-mono-num text-sm text-slate-500">{formatSerial(num)}</span>
      ),
    },
    {
      title: 'Job Title',
      dataIndex: 'title',
      key: 'title',
      render: (title: string, record: JobRecord) => (
        <div className="min-w-0">
          <div className="text-[15px] font-medium text-slate-900 leading-snug">{title}</div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">
            {record.company} · {record.location} · {record.documents.length}{' '}
            {record.documents.length === 1 ? 'doc' : 'docs'}
          </div>
        </div>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 140,
      render: (status: JobStatus) => <JobStatusText status={status} />,
    },
    {
      title: '',
      key: 'actions',
      width: 228,
      align: 'right',
      render: (_: unknown, record: JobRecord) => (
        <div className="inline-flex items-center justify-end gap-2">
          <Popconfirm
            title="Reject this job?"
            description="Marks this job as REJECTED and removes it from Filtered (end of cycle)."
            okText="Reject"
            okButtonProps={{ danger: true }}
            onConfirm={async () => {
              const ok = await handleReject(record.id);
              if (ok) message.success('Job marked as REJECTED');
            }}
          >
            <Button danger type="text" className="h-9 px-3 whitespace-nowrap">
              Reject
            </Button>
          </Popconfirm>
          <Button
            type="default"
            onClick={() => setSelectedJobId(record.id)}
            className="h-9 px-4 whitespace-nowrap border-slate-200 text-slate-700 hover:!border-indigo-500 hover:!text-indigo-700"
          >
            View Details
          </Button>
        </div>
      ),
    },
  ];

  const queueColumns: TableColumnsType<JobRecord> = [
    {
      title: '#',
      dataIndex: 'serialNumber',
      key: 'serialNumber',
      width: 68,
      render: (num: number) => (
        <span className="font-mono-num text-sm text-slate-500">{formatSerial(num)}</span>
      ),
    },
    {
      title: 'Job Title',
      dataIndex: 'title',
      key: 'title',
      render: (title: string, record: JobRecord) => (
        <div className="min-w-0">
          <div className="text-[15px] font-medium text-slate-900 leading-snug">{title}</div>
          <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
            <span>{record.company}</span>
            {record.approvedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">Approved {formatTimestamp(record.approvedAt)}</span>
              </>
            )}
          </div>
        </div>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 150,
      render: (status: JobStatus) => <JobStatusText status={status} />,
    },
    {
      title: '',
      key: 'actions',
      width: 140,
      align: 'right',
      render: (_: unknown, record: JobRecord) => (
        <Button
          type="text"
          onClick={() => setSelectedJobId(record.id)}
          className="h-9 px-3 text-indigo-600 hover:!text-indigo-800 whitespace-nowrap"
        >
          View Details
        </Button>
      ),
    },
  ];

  const issueColumns: TableColumnsType<JobRecord> = [
    {
      title: '#',
      dataIndex: 'serialNumber',
      key: 'serialNumber',
      width: 68,
      render: (num: number) => (
        <span className="font-mono-num text-sm text-slate-500">{formatSerial(num)}</span>
      ),
    },
    {
      title: 'Issue & Conversation',
      dataIndex: 'title',
      key: 'title',
      render: (title: string, record: JobRecord) => {
        const iss = record.issue;
        const msgs = iss?.messages ?? [];
        const lastMsg = msgs[msgs.length - 1];
        const preview = lastMsg
          ? `${lastMsg.sender === 'user' ? 'You' : 'Agent'}: ${lastMsg.body}`
          : record.humanInputs || 'Open issue conversation';
        return (
          <div className="min-w-0 max-w-xl space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-[15px] leading-snug ${
                  iss?.hasUnreadForUser ? 'font-semibold text-slate-900' : 'font-medium text-slate-900'
                }`}
              >
                {title}
              </span>
              {iss && <IssueRaiserBadge issueType={iss.issueType} />}
              {iss?.hasUnreadForUser && (
                <span className="text-[11px] font-semibold text-red-600 whitespace-nowrap">
                  New update
                </span>
              )}
            </div>
            <div className="text-xs text-slate-600 truncate">{preview}</div>
            <div className="font-mono-num text-[11px] text-slate-400">
              {record.company} · {msgs.length} {msgs.length === 1 ? 'msg' : 'msgs'} · Updated{' '}
              {formatTimestamp(record.updatedAt)}
            </div>
          </div>
        );
      },
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 210,
      render: (status: JobStatus) => <JobStatusText status={status} />,
    },
    {
      title: '',
      key: 'actions',
      width: 120,
      align: 'right',
      render: (_: unknown, record: JobRecord) => (
        <Button
          type={
            record.status === 'ISSUE' ||
            (record.status === 'PENDING' && record.issue?.issueType === 'user') ||
            record.issue?.hasUnreadForUser
              ? 'primary'
              : 'default'
          }
          onClick={() => setSelectedJobId(record.id)}
          className="h-9 px-4 whitespace-nowrap"
        >
          Open
        </Button>
      ),
    },
  ];

  const completedColumns: TableColumnsType<JobRecord> = [
    {
      title: '#',
      dataIndex: 'serialNumber',
      key: 'serialNumber',
      width: 68,
      render: (num: number) => (
        <span className="font-mono-num text-sm text-slate-500">{formatSerial(num)}</span>
      ),
    },
    {
      title: 'Job Title',
      dataIndex: 'title',
      key: 'title',
      render: (title: string, record: JobRecord) => (
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] font-medium text-slate-900 leading-snug">{title}</span>
          </div>
          <div className="text-xs text-slate-500 truncate">
            {record.company} · {record.location} · Completed{' '}
            {formatTimestamp(record.completedAt || record.processedAt || record.updatedAt)}
          </div>
        </div>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 150,
      render: (status: JobStatus) => <JobStatusText status={status} />,
    },
    {
      title: '',
      key: 'actions',
      width: 140,
      align: 'right',
      render: (_: unknown, record: JobRecord) => (
        <Button
          type="text"
          onClick={() => setSelectedJobId(record.id)}
          className="h-9 px-3 text-slate-600 hover:!text-slate-900 whitespace-nowrap"
        >
          View Details
        </Button>
      ),
    },
  ];

  const tabItems = [
    {
      key: 'filtered',
      label: (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span>{JOB_TAB_LABELS.filtered}</span>
          <span className="font-mono-num text-xs text-slate-400">{filteredJobs.length}</span>
        </span>
      ),
      children:
        filteredJobs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
            <Empty
              description={
                jobs.length === 0
                  ? 'Your Cloud Firestore workspace is empty. Load sample jobs or add one from the Agent portal.'
                  : 'No jobs currently in FILTERED status.'
              }
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            >
              <div className="flex flex-wrap items-center justify-center gap-2">
                {jobs.length === 0 && !sampleSeeded && (
                  <Button
                    type="primary"
                    loading={seeding}
                    icon={<Database className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => void handleLoadSamples()}
                  >
                    Load Sample Data
                  </Button>
                )}
                {allQueuedJobs.length > 0 && (
                  <Button onClick={() => setActiveTab('queue')}>Go to Approved / Queue</Button>
                )}
              </div>
            </Empty>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden job-table">
            <Table<JobRecord>
              rowKey="id"
              columns={filteredColumns}
              dataSource={filteredJobs}
              pagination={false}
              scroll={{ x: 640 }}
            />
          </div>
        ),
    },
    {
      key: 'queue',
      label: (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span>{JOB_TAB_LABELS.queue}</span>
          <span className="font-mono-num text-xs text-slate-400">{allQueuedJobs.length}</span>
        </span>
      ),
      children: (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
              {(
                [
                  { value: 'all', label: 'All' },
                  { value: 'QUEUED', label: 'QUEUED' },
                  { value: 'PROCESSING', label: 'PROCESSING' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setQueueFilter(opt.value)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    queueFilter === opt.value
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500 whitespace-nowrap">
              QUEUED (waiting) · PROCESSING (agent applying)
            </span>
          </div>

          {visibleQueuedJobs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
              <Empty
                description={
                  queueFilter === 'all'
                    ? 'No jobs in Approved / Queue yet. Approve a role from Filtered to start.'
                    : `No jobs currently in ${queueFilter} status.`
                }
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              >
                {queueFilter === 'all' ? (
                  <Button type="primary" onClick={() => setActiveTab('filtered')}>
                    Review Filtered Jobs
                  </Button>
                ) : (
                  <Button onClick={() => setQueueFilter('all')}>Show All</Button>
                )}
              </Empty>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden job-table">
              <Table<JobRecord>
                rowKey="id"
                columns={queueColumns}
                dataSource={visibleQueuedJobs}
                pagination={false}
                scroll={{ x: 640 }}
              />
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'issues',
      label: (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span>{JOB_TAB_LABELS.issues}</span>
          <span
            className={`font-mono-num text-xs ${
              actionNeededIssuesCount > 0 ? 'font-semibold text-orange-700' : 'text-slate-400'
            }`}
          >
            {issueJobs.length}
          </span>
        </span>
      ),
      children: (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500 m-0">
              <span className="font-semibold text-emerald-700">Green = Raised by User</span> (only
              User resolves in PENDING) ·{' '}
              <span className="font-semibold text-orange-700">Orange = Raised by Agent</span> (only
              Agent resolves in WORKING). Sorted by PENDING first (most recent), then ISSUE, WORKING,
              and CHANGES_REQUESTED.
            </p>
          </div>

          {issueJobs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
              <Empty
                description="No open issue conversations. Give feedback on a Filtered job or wait for Agent blockers."
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden job-table">
              <Table<JobRecord>
                rowKey="id"
                columns={issueColumns}
                dataSource={issueJobs}
                pagination={false}
                scroll={{ x: 700 }}
                rowClassName={(record) =>
                  record.issue?.issueType === 'user'
                    ? 'bg-emerald-50/35'
                    : 'bg-orange-50/35'
                }
              />
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'completed',
      label: (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span>{JOB_TAB_LABELS.completed}</span>
          <span
            className={`font-mono-num text-xs ${
              completedJobs.length > 0 ? 'font-semibold text-emerald-700' : 'text-slate-400'
            }`}
          >
            {completedJobs.length}
          </span>
        </span>
      ),
      children:
        completedJobs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
            <Empty
              description="No completed applications yet."
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            />
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden job-table">
            <Table<JobRecord>
              rowKey="id"
              columns={completedColumns}
              dataSource={completedJobs}
              pagination={false}
              scroll={{ x: 640 }}
            />
          </div>
        ),
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="sticky top-0 z-30 h-[60px] bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            type="text"
            aria-label="Open navigation menu"
            icon={<Menu className="h-5 w-5 text-slate-700" aria-hidden="true" />}
            onClick={() => setDrawerOpen(true)}
            className="h-10 w-10 shrink-0"
          />
          <span className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            JobPulse
          </span>
        </div>

        <Button
          type="text"
          icon={<ArrowLeftRight className="h-4 w-4 text-slate-500" aria-hidden="true" />}
          onClick={() => void exitPortal()}
          className="h-9 px-3 text-slate-600 hover:!text-slate-900 whitespace-nowrap shrink-0"
        >
          Switch Portal
        </Button>
      </header>

      <Drawer
        title={
          <span className="font-display text-base font-semibold text-slate-900">JobPulse</span>
        }
        placement="left"
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        size={272}
        styles={{
          body: { display: 'flex', flexDirection: 'column', justifyContent: 'space-between' },
        }}
      >
        <nav aria-label="Primary navigation" className="space-y-1">
          <button
            type="button"
            onClick={() => {
              setActivePage('dashboard');
              setSelectedJobId(null);
              setDrawerOpen(false);
            }}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              activePage === 'dashboard'
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Dashboard</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActivePage('jobs');
              setSelectedJobId(null);
              setDrawerOpen(false);
            }}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              activePage === 'jobs'
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Briefcase className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Jobs</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActivePage('updates');
              setSelectedJobId(null);
              setDrawerOpen(false);
            }}
            className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              activePage === 'updates'
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span className="inline-flex items-center gap-3">
              <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Employer Updates</span>
            </span>
            {unreadUpdatesCount > 0 && (
              <span className="font-mono-num text-xs font-semibold text-indigo-600">
                {unreadUpdatesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setActivePage('documents');
              setSelectedJobId(null);
              setDrawerOpen(false);
            }}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              activePage === 'documents'
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>My Documents</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActivePage('preferences');
              setSelectedJobId(null);
              setDrawerOpen(false);
            }}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              activePage === 'preferences'
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <UserCog className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Preferences</span>
          </button>
        </nav>

        <div className="pt-4 border-t border-slate-200 space-y-4">
          <div className="px-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Linked Agent
              </span>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  agentConnected ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                <Bot className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{agentConnected ? 'Connected' : 'Offline'}</span>
              </span>
            </div>
            <div className="text-xs font-medium text-slate-800 truncate">{agentLabel}</div>
            {user && (
              <div className="text-xs text-slate-500 truncate">
                {user.displayName || user.email}
              </div>
            )}
            <div className="font-mono-num text-[11px] text-slate-400">
              {agentLastSeenAt
                ? `Last seen ${formatTimestamp(agentLastSeenAt)}`
                : 'Not linked yet'}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-1">
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                void exitPortal();
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Switch Portal</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                void signOutAccount();
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </Drawer>

      <main className="flex-1">
        {cloudError && (
          <div className="max-w-[1040px] mx-auto px-4 sm:px-6 pt-4">
            <Alert type="error" showIcon title={cloudError} />
          </div>
        )}

        {dataLoading ? (
          <div className="py-24 flex items-center justify-center">
            <Spin size="large" description="Syncing with Cloud Firestore..." />
          </div>
        ) : activePage === 'dashboard' && !selectedJob ? (
          <DashboardView
            jobs={jobs}
            onNavigateJobs={(tab) => {
              setSelectedJobId(null);
              setActiveTab(tab);
              setActivePage('jobs');
            }}
            onNavigateUpdates={() => {
              setSelectedJobId(null);
              setActivePage('updates');
            }}
            onOpenJob={(jobId) => {
              setSelectedJobId(jobId);
            }}
          />
        ) : activePage === 'documents' ? (
          <MyDocumentsView />
        ) : activePage === 'preferences' ? (
          <PreferencesView />
        ) : selectedJob ? (
          <JobDetailView
            job={selectedJob}
            actor="user"
            onBack={() => setSelectedJobId(null)}
            onApprove={handleApprove}
            onReject={handleReject}
            onGiveFeedback={async (id, comment) => {
              const ok = await giveJobFeedback(id, comment);
              if (ok) {
                setSelectedJobId(id);
                setActiveTab('issues');
              }
              return ok;
            }}
            onReplyUserIssue={replyUserIssue}
            onResolveIssue={async (id, actor) => {
              const ok = await resolveJobIssue(id, actor);
              if (ok) {
                setActiveTab('queue');
              }
              return ok;
            }}
            onAbortIssue={async (id) => {
              const ok = await abortJobIssue(id);
              if (ok) {
                setSelectedJobId(null);
              }
              return ok;
            }}
            onMarkIssueSeen={markJobIssueSeen}
          />
        ) : activePage === 'updates' ? (
          <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-7 sm:py-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 m-0">
                  Employer Updates
                </h1>
                <p className="text-sm text-slate-500 mt-1 mb-0">
                  Interviews stay pinned at the top in green. Rejected roles are marked in red with
                  a crossed-line animation.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {unreadUpdatesCount > 0 && (
                  <Button
                    type="text"
                    size="small"
                    onClick={() => void markAllUpdatesRead()}
                    className="text-slate-600 hover:!text-slate-900 whitespace-nowrap"
                  >
                    Mark all read
                  </Button>
                )}
                <Button
                  type="text"
                  size="small"
                  icon={<BellRing className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => void handleSimulateUpdate()}
                  className="text-slate-500 hover:!text-indigo-700 whitespace-nowrap"
                  title="Preview an incoming email status notification"
                >
                  Simulate Update
                </Button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
              {updateRows.length === 0 ? (
                <div className="py-16 px-6">
                  <Empty description="No tracked jobs yet." image={Empty.PRESENTED_IMAGE_SIMPLE} />
                </div>
              ) : (
                updateRows.map((job) => {
                  const isExpanded = expandedUpdateId === job.id;
                  const hasUpdate = job.update.status !== 'waiting';
                  const isInterview = job.update.status === 'interview';
                  const isRejected = job.update.status === 'rejected';
                  const rowBgClass = isInterview
                    ? 'bg-emerald-50/75 border-l-4 border-l-emerald-600'
                    : isRejected
                      ? 'bg-red-50/60 border-l-4 border-l-red-500'
                      : hasUpdate && !job.update.read
                        ? 'bg-indigo-50/35 border-l-4 border-l-indigo-500'
                        : 'bg-white border-l-4 border-l-transparent';

                  return (
                    <div
                      key={`${job.id}-${job.update.status}`}
                      className={`transition-colors ${rowBgClass}`}
                    >
                      <div className="px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedUpdateId(isExpanded ? null : job.id);
                            if (!job.update.read) void markUpdateRead(job.id);
                          }}
                          className="flex-1 min-w-0 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`font-mono-num text-xs shrink-0 ${
                                  isInterview
                                    ? 'text-emerald-700 font-semibold'
                                    : isRejected
                                      ? 'text-red-500'
                                      : 'text-slate-400'
                                }`}
                              >
                                {formatSerial(job.serialNumber)}
                              </span>
                              <span
                                className={`text-[15px] leading-snug ${
                                  isRejected
                                    ? 'font-medium text-red-700 rejected-strike'
                                    : isInterview
                                      ? 'font-semibold text-emerald-900'
                                      : hasUpdate && !job.update.read
                                        ? 'font-semibold text-slate-900'
                                        : 'font-medium text-slate-900'
                                }`}
                              >
                                {job.title}
                              </span>
                            </div>
                            <div
                              className={`text-xs pl-7 flex flex-wrap items-center gap-x-2 ${
                                isInterview
                                  ? 'text-emerald-800/85'
                                  : isRejected
                                    ? 'text-red-600/85'
                                    : 'text-slate-500'
                              }`}
                            >
                              <span>{job.company}</span>
                              <span aria-hidden="true">·</span>
                              <span className={isRejected ? 'rejected-strike' : undefined}>
                                {job.update.headline}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-4 shrink-0 pl-7 sm:pl-0">
                            <div className="sm:text-right">
                              <UpdateStatusText status={job.update.status} />
                              <div className="font-mono-num text-xs text-slate-500 mt-0.5 whitespace-nowrap">
                                {job.update.updatedAt
                                  ? formatTimestamp(job.update.updatedAt)
                                  : 'Waiting'}
                              </div>
                            </div>
                            <ChevronRight
                              className={`h-4 w-4 text-slate-400 transition-transform duration-150 shrink-0 ${
                                isExpanded ? 'rotate-90' : ''
                              }`}
                              aria-hidden="true"
                            />
                          </div>
                        </button>

                        {/* Quick Update Actions */}
                        <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                          {!isRejected && (
                            <Button
                              size="small"
                              danger
                              icon={<XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={async () => {
                                const ok = await markJobUpdateRejected(job.id);
                                if (ok) message.info('Update marked as Rejected');
                              }}
                              className="h-8 px-2.5 whitespace-nowrap"
                              title="Manually mark this application status as rejected"
                            >
                              Reject
                            </Button>
                          )}
                          {hasUpdate && (
                            <Popconfirm
                              title="Delete this employer update?"
                              description="Clears the status update and resets it to Waiting. The job itself stays safe."
                              okText="Delete"
                              okButtonProps={{ danger: true }}
                              onConfirm={async () => {
                                const ok = await deleteJobUpdate(job.id);
                                if (ok) {
                                  if (expandedUpdateId === job.id) setExpandedUpdateId(null);
                                  message.success('Employer update deleted');
                                }
                              }}
                            >
                              <Button
                                size="small"
                                type="text"
                                icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                className="h-8 w-8 text-slate-500 hover:!text-red-600"
                                aria-label="Delete employer update"
                                title="Delete update"
                              />
                            </Popconfirm>
                          )}
                        </div>
                      </div>

                      {isExpanded && (
                        <div
                          className={`px-4 sm:px-6 pb-5 pt-3 pl-11 sm:pl-13 border-t space-y-3 ${
                            isInterview
                              ? 'border-emerald-200/70 bg-emerald-50/50'
                              : isRejected
                                ? 'border-red-200/70 bg-red-50/40'
                                : 'border-slate-100 bg-slate-50/50'
                          }`}
                        >
                          <p
                            className={`text-sm m-0 leading-relaxed ${
                              isRejected ? 'text-red-700/90' : 'text-slate-700'
                            }`}
                          >
                            {job.update.summary || 'No email summary recorded yet.'}
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              size="small"
                              onClick={() => setSelectedJobId(job.id)}
                              className="h-8 px-3"
                            >
                              Open Job Details
                            </Button>
                            {!isRejected && (
                              <Button
                                size="small"
                                danger
                                icon={<XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                                onClick={async () => {
                                  const ok = await markJobUpdateRejected(job.id);
                                  if (ok) message.info('Update marked as Rejected');
                                }}
                                className="h-8 px-3"
                              >
                                Mark as Rejected
                              </Button>
                            )}
                            {hasUpdate && (
                              <Popconfirm
                                title="Delete this employer update?"
                                description="Clears the status update and resets it to Waiting. The job itself stays safe."
                                okText="Delete"
                                okButtonProps={{ danger: true }}
                                onConfirm={async () => {
                                  const ok = await deleteJobUpdate(job.id);
                                  if (ok) {
                                    setExpandedUpdateId(null);
                                    message.success('Employer update deleted');
                                  }
                                }}
                              >
                                <Button
                                  size="small"
                                  icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                  className="h-8 px-3 text-slate-600 hover:!text-red-600 hover:!border-red-300"
                                >
                                  Delete Update
                                </Button>
                              </Popconfirm>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div
            className="max-w-[1040px] mx-auto px-4 sm:px-6 py-7 sm:py-8"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <div className="mb-4">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 m-0">
                Jobs
              </h1>
            </div>

            <Tabs
              activeKey={activeTab}
              onChange={(key) => setActiveTab(key as UserJobsTab)}
              items={tabItems}
              size="large"
              tabBarGutter={28}
            />
          </div>
        )}
      </main>
    </div>
  );
}
