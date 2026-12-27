import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Empty,
  Form,
  Input,
  Popconfirm,
  Select,
  Spin,
  Table,
  Tabs,
} from 'antd';
import type { TableColumnsType } from 'antd';
import {
  ArrowLeft,
  ArrowLeftRight,
  Database,
  Pencil,
  Play,
  Plus,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { DOCUMENT_CATEGORY_OPTIONS } from '../store/seedData';
import { LIMITS, normalizePostedDate } from '../firebase/validators';
import type {
  AgentTab,
  CreateOrUpdateJobInput,
  JobDocumentInput,
  JobRecord,
  JobStatus,
} from '../types';
import {
  formatSerial,
  formatTimestamp,
  getJobTabForStatus,
  IssueRaiserBadge,
  JOB_TAB_LABELS,
  JobStatusText,
} from './StatusIndicator';
import { JobDetailView } from './JobDetailView';
import { UserDetailsView } from './UserDetailsView';

const { TextArea } = Input;

type AgentSubView =
  | { mode: 'list' }
  | { mode: 'create' }
  | { mode: 'edit'; jobId: string }
  | { mode: 'detail'; jobId: string };

const EMPTY_CREATE_DOCUMENTS: JobDocumentInput[] = [
  {
    category: 'cv',
    title: '',
    overleafUrl: '',
    description: '',
  },
  {
    category: 'motivation_letter',
    title: '',
    overleafUrl: '',
    description: '',
  },
];

export function AgentPortal() {
  const {
    user,
    jobs,
    dataLoading,
    cloudError,
    sampleSeeded,
    exitPortal,
    createJob,
    updateJob,
    deleteJob,
    updateJobDocuments,
    pickUpQueuedJob,
    completeJob,
    raiseAgentIssue,
    pickUpIssue,
    replyAgentIssueChanges,
    askAgentIssueQuestion,
    resolveJobIssue,
    markJobIssueSeen,
    pushJobUpdate,
    loadSampleData,
  } = useAppStore();
  const { message, notification } = App.useApp();

  const [activeTab, setActiveTab] = useState<AgentTab>('filtered');
  const [subView, setSubView] = useState<AgentSubView>({ mode: 'list' });
  const [savingJob, setSavingJob] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [jobForm] = Form.useForm<CreateOrUpdateJobInput>();

  const seenAgentWorkflowRef = useRef<
    Record<string, { status: JobStatus; lastUserReplyAt: string | null }>
  >({});
  const workflowInitRef = useRef(false);

  useEffect(() => {
    if (
      !dataLoading &&
      (subView.mode === 'edit' || subView.mode === 'detail') &&
      !jobs.some((j) => j.id === subView.jobId)
    ) {
      setSubView({ mode: 'list' });
      message.info('This job was deleted from Firestore.');
    }
  }, [dataLoading, jobs, subView, message]);

  // Real-time notifications for User actions (Approve, Feedback, Reply, Resolve, Abort)
  useEffect(() => {
    if (dataLoading) return;
    if (!workflowInitRef.current) {
      const init: Record<string, { status: JobStatus; lastUserReplyAt: string | null }> = {};
      for (const job of jobs) {
        init[job.id] = {
          status: job.status,
          lastUserReplyAt: job.issue?.lastUserReplyAt ?? null,
        };
      }
      seenAgentWorkflowRef.current = init;
      workflowInitRef.current = true;
      return;
    }

    const prevMap = seenAgentWorkflowRef.current;
    for (const job of jobs) {
      const prev = prevMap[job.id];
      const nextUserReplyAt = job.issue?.lastUserReplyAt ?? null;
      if (prev) {
        const statusChanged = prev.status !== job.status;
        const newUserReply =
          nextUserReplyAt && nextUserReplyAt !== prev.lastUserReplyAt;

        if (job.status === 'QUEUED' && prev.status === 'FILTERED') {
          notification.success({
            title: `User approved Job #${formatSerial(job.serialNumber)}`,
            description: `${job.title} — ready in Approved / Queue (QUEUED)`,
            placement: 'topRight',
            duration: 6,
            onClick: () => {
              setActiveTab('queue');
              setSubView({ mode: 'detail', jobId: job.id });
            },
          });
        } else if (job.status === 'CHANGES_REQUESTED' && statusChanged) {
          notification.warning({
            title: `User requested changes on #${formatSerial(job.serialNumber)}`,
            description: `${job.title} — User Issue opened (CHANGES_REQUESTED)`,
            placement: 'topRight',
            duration: 6,
            onClick: () => {
              setActiveTab('issues');
              setSubView({ mode: 'detail', jobId: job.id });
            },
          });
        } else if (job.status === 'PENDING' && (newUserReply || prev.status === 'ISSUE')) {
          notification.info({
            title: `User replied on #${formatSerial(job.serialNumber)}`,
            description: `${job.title} — status is now PENDING`,
            placement: 'topRight',
            duration: 6,
            onClick: () => {
              setActiveTab('issues');
              setSubView({ mode: 'detail', jobId: job.id });
            },
          });
        } else if (
          job.status === 'QUEUED' &&
          prev.status === 'PENDING' &&
          job.issue?.issueType === 'user'
        ) {
          notification.success({
            title: `User marked Issue Resolved on #${formatSerial(job.serialNumber)}`,
            description: `${job.title} — moved automatically to Approved / Queue (QUEUED)`,
            placement: 'topRight',
            duration: 6,
            onClick: () => {
              setActiveTab('queue');
              setSubView({ mode: 'detail', jobId: job.id });
            },
          });
        } else if (job.status === 'ABORTED' && statusChanged) {
          notification.error({
            title: `User aborted #${formatSerial(job.serialNumber)}`,
            description: `${job.title} — status set to ABORTED`,
            placement: 'topRight',
            duration: 6,
            onClick: () => {
              setSubView({ mode: 'detail', jobId: job.id });
            },
          });
        }
      }
      prevMap[job.id] = {
        status: job.status,
        lastUserReplyAt: nextUserReplyAt,
      };
    }
  }, [dataLoading, jobs, notification]);

  const filteredJobs = useMemo(
    () =>
      jobs
        .filter((j) => getJobTabForStatus(j.status) === 'filtered')
        .sort((a, b) => b.serialNumber - a.serialNumber),
    [jobs],
  );

  const queuedJobs = useMemo(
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

  // Priority in Agent Issues tab:
  // 1) WORKING (sorted by workingAt newest first)
  // 2) CHANGES_REQUESTED & PENDING (sorted by lastUserReplyAt newest first)
  // 3) ISSUE (waiting for user reply)
  const issueJobs = useMemo(() => {
    const rank = (status: JobStatus): number => {
      if (status === 'WORKING') return 0;
      if (status === 'CHANGES_REQUESTED' || status === 'PENDING') return 1;
      return 2;
    };
    return jobs
      .filter((j) => getJobTabForStatus(j.status) === 'issues')
      .sort((a, b) => {
        const ra = rank(a.status);
        const rb = rank(b.status);
        if (ra !== rb) return ra - rb;
        if (a.status === 'WORKING') {
          const aw = new Date(a.issue?.workingAt || a.updatedAt).getTime();
          const bw = new Date(b.issue?.workingAt || b.updatedAt).getTime();
          return bw - aw;
        }
        const au = a.issue?.lastUserReplyAt
          ? new Date(a.issue.lastUserReplyAt).getTime()
          : 0;
        const bu = b.issue?.lastUserReplyAt
          ? new Date(b.issue.lastUserReplyAt).getTime()
          : 0;
        if (au !== bu) return bu - au;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [jobs]);

  const unreadAgentIssuesCount = useMemo(
    () => issueJobs.filter((j) => Boolean(j.issue?.hasUnreadForAgent)).length,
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

  const detailJob =
    subView.mode === 'detail' ? jobs.find((j) => j.id === subView.jobId) || null : null;

  const openCreateView = () => {
    jobForm.resetFields();
    jobForm.setFieldsValue({
      documents: EMPTY_CREATE_DOCUMENTS.map((d) => ({ ...d })),
    });
    setSubView({ mode: 'create' });
  };

  const openEditView = (job: JobRecord) => {
    jobForm.setFieldsValue({
      title: job.title,
      company: job.company,
      location: job.location,
      workMode: job.workMode,
      postedDate: normalizePostedDate(job.postedDate),
      applicationUrl: job.applicationUrl || '',
      description: job.description,
      aiModifications: job.aiModifications,
      documents:
        job.documents.length > 0
          ? job.documents.map((d) => ({
              id: d.id,
              category: d.category,
              title: d.title,
              overleafUrl: d.overleafUrl,
              description: d.description,
            }))
          : EMPTY_CREATE_DOCUMENTS.map((d) => ({ ...d })),
    });
    setSubView({ mode: 'edit', jobId: job.id });
  };

  const handleSaveJob = async (values: CreateOrUpdateJobInput) => {
    const cleanDocs = (values.documents || []).filter(
      (d) => d && (d.title?.trim() || d.overleafUrl?.trim()),
    );
    if (cleanDocs.length === 0) {
      message.warning('Add at least one document with a title and Overleaf URL.');
      return;
    }

    const payload: CreateOrUpdateJobInput = {
      ...values,
      documents: cleanDocs.slice(0, LIMITS.maxDocumentsPerJob),
    };

    setSavingJob(true);
    try {
      if (subView.mode === 'edit') {
        const ok = await updateJob(subView.jobId, payload);
        if (ok) {
          message.success('Job updated in Firestore');
          setSubView({ mode: 'list' });
          setActiveTab('filtered');
        }
      } else {
        const ok = await createJob(payload);
        if (ok) {
          message.success('Job created in Filtered (FILTERED)');
          setSubView({ mode: 'list' });
          setActiveTab('filtered');
        }
      }
    } finally {
      setSavingJob(false);
    }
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
      width: 210,
      align: 'right',
      render: (_: unknown, record: JobRecord) => (
        <div className="inline-flex items-center gap-1">
          <Button
            type="default"
            size="small"
            onClick={() => setSubView({ mode: 'detail', jobId: record.id })}
            className="h-9 px-3 whitespace-nowrap"
          >
            View
          </Button>
          <Button
            type="text"
            size="small"
            aria-label={`Edit ${record.title}`}
            icon={<Pencil className="h-4 w-4 text-slate-500" aria-hidden="true" />}
            onClick={() => openEditView(record)}
            className="h-9 w-9"
          />
          <Popconfirm
            title="Delete this job?"
            description="Removes the job completely from Firestore for both portals."
            okText="Delete"
            okButtonProps={{ danger: true }}
            onConfirm={async () => {
              const ok = await deleteJob(record.id);
              if (ok) message.success('Job deleted from Firestore');
            }}
          >
            <Button
              type="text"
              size="small"
              aria-label={`Delete ${record.title}`}
              icon={
                <Trash2
                  className="h-4 w-4 text-slate-500 hover:text-red-600"
                  aria-hidden="true"
                />
              }
              className="h-9 w-9"
            />
          </Popconfirm>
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
      title: 'Approved Job',
      dataIndex: 'title',
      key: 'title',
      render: (title: string, record: JobRecord) => (
        <div className="min-w-0 max-w-xl">
          <div className="text-[15px] font-medium text-slate-900 leading-snug">{title}</div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">
            {record.company}
            {record.humanInputs ? ` · Feedback: ${record.humanInputs}` : ''}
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
      width: 220,
      align: 'right',
      render: (_: unknown, record: JobRecord) => (
        <div className="inline-flex items-center justify-end gap-2">
          {record.status === 'QUEUED' && (
            <Button
              type="primary"
              size="small"
              icon={<Play className="h-3.5 w-3.5" aria-hidden="true" />}
              loading={busyRowId === record.id}
              onClick={async () => {
                setBusyRowId(record.id);
                try {
                  const ok = await pickUpQueuedJob(record.id);
                  if (ok) {
                    message.success('Picked up job — status is now PROCESSING');
                    setSubView({ mode: 'detail', jobId: record.id });
                  }
                } finally {
                  setBusyRowId(null);
                }
              }}
              className="h-9 px-3 whitespace-nowrap"
            >
              Pick up job
            </Button>
          )}
          <Button
            type={record.status === 'PROCESSING' ? 'primary' : 'default'}
            onClick={() => setSubView({ mode: 'detail', jobId: record.id })}
            className="h-9 px-4 whitespace-nowrap"
          >
            {record.status === 'PROCESSING' ? 'Apply & Manage' : 'View'}
          </Button>
        </div>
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
          ? `${lastMsg.sender === 'user' ? 'User' : 'Agent'}: ${lastMsg.body}`
          : 'Open issue conversation';
        return (
          <div className="min-w-0 max-w-xl space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-[15px] leading-snug ${
                  iss?.hasUnreadForAgent
                    ? 'font-semibold text-slate-900'
                    : 'font-medium text-slate-900'
                }`}
              >
                {title}
              </span>
              {iss && <IssueRaiserBadge issueType={iss.issueType} />}
              {iss?.hasUnreadForAgent && (
                <span className="text-[11px] font-semibold text-red-600 whitespace-nowrap">
                  New reply
                </span>
              )}
            </div>
            <div className="text-xs text-slate-600 truncate">{preview}</div>
            <div className="font-mono-num text-[11px] text-slate-400">
              {record.company} · {msgs.length} {msgs.length === 1 ? 'msg' : 'msgs'}
              {record.status === 'WORKING' && iss?.workingAt
                ? ` · Working since ${formatTimestamp(iss.workingAt)}`
                : iss?.lastUserReplyAt
                  ? ` · User replied ${formatTimestamp(iss.lastUserReplyAt)}`
                  : ` · Updated ${formatTimestamp(record.updatedAt)}`}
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
      width: 200,
      align: 'right',
      render: (_: unknown, record: JobRecord) => (
        <div className="inline-flex items-center justify-end gap-2">
          {(record.status === 'CHANGES_REQUESTED' || record.status === 'PENDING') && (
            <Button
              type="primary"
              size="small"
              icon={<Wrench className="h-3.5 w-3.5" aria-hidden="true" />}
              loading={busyRowId === record.id}
              onClick={async () => {
                setBusyRowId(record.id);
                try {
                  const ok = await pickUpIssue(record.id);
                  if (ok) {
                    message.success('Picked up issue — status is now WORKING');
                    setSubView({ mode: 'detail', jobId: record.id });
                  }
                } finally {
                  setBusyRowId(null);
                }
              }}
              className="h-9 px-3 whitespace-nowrap"
            >
              Pick up
            </Button>
          )}
          <Button
            type={record.status === 'WORKING' ? 'primary' : 'default'}
            onClick={() => setSubView({ mode: 'detail', jobId: record.id })}
            className="h-9 px-4 whitespace-nowrap"
          >
            {record.status === 'WORKING' ? 'Work on Issue' : 'View'}
          </Button>
        </div>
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
      width: 110,
      align: 'right',
      render: (_: unknown, record: JobRecord) => (
        <Button
          type="text"
          onClick={() => setSubView({ mode: 'detail', jobId: record.id })}
          className="h-9 px-3 text-slate-600 hover:!text-slate-900 whitespace-nowrap"
        >
          View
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
      children: (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-slate-500 m-0">
              Jobs added here start as <strong>FILTERED</strong> and sync live to the User&apos;s
              Filtered tab for decision.
            </p>
            <Button
              type="primary"
              icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={openCreateView}
              className="h-10 px-4 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Add New Job
            </Button>
          </div>

          {filteredJobs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
              <Empty
                description={
                  jobs.length === 0
                    ? 'No jobs in Cloud Firestore yet. Add a filtered job or load sample records.'
                    : 'No jobs currently in FILTERED status.'
                }
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              >
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button type="primary" onClick={openCreateView}>
                    Add New Job
                  </Button>
                  {jobs.length === 0 && !sampleSeeded && (
                    <Button
                      loading={seeding}
                      icon={<Database className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => void handleLoadSamples()}
                    >
                      Load Sample Data
                    </Button>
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
          )}
        </div>
      ),
    },
    {
      key: 'queue',
      label: (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span>{JOB_TAB_LABELS.queue}</span>
          <span
            className={`font-mono-num text-xs ${
              queuedJobs.length > 0 ? 'font-semibold text-indigo-600' : 'text-slate-400'
            }`}
          >
            {queuedJobs.length}
          </span>
        </span>
      ),
      children: (
        <div className="space-y-4">
          <p className="text-sm text-slate-500 m-0">
            Pick up <strong>QUEUED</strong> jobs to start applying (<code>PROCESSING</code>). Click{' '}
            <strong>Apply &amp; Manage</strong> to mark <strong>Completed</strong> or raise an
            issue (<code>ISSUE</code>).
          </p>

          {queuedJobs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
              <Empty
                description="No QUEUED or PROCESSING jobs right now."
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden job-table">
              <Table<JobRecord>
                rowKey="id"
                columns={queueColumns}
                dataSource={queuedJobs}
                pagination={false}
                scroll={{ x: 660 }}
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
              issueJobs.length > 0 ? 'font-semibold text-orange-700' : 'text-slate-400'
            }`}
          >
            {issueJobs.length}
          </span>
        </span>
      ),
      children: (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-500 m-0">
              <span className="font-semibold text-emerald-700">Green = Raised by User</span> ·{' '}
              <span className="font-semibold text-orange-700">Orange = Raised by Agent</span>.{' '}
              WORKING first, then CHANGES_REQUESTED &amp; PENDING by latest user reply, then ISSUE.
              {unreadAgentIssuesCount > 0 && (
                <span className="font-medium text-red-600">
                  {' '}
                  · {unreadAgentIssuesCount} unread
                </span>
              )}
            </p>
          </div>

          {issueJobs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
              <Empty
                description="No active issue conversations."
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
                scroll={{ x: 720 }}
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
    {
      key: 'user_details',
      label: <span className="whitespace-nowrap">User Details</span>,
      children: <UserDetailsView />,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="sticky top-0 z-30 h-[60px] bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
        <span className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          JobPulse Agent
        </span>

        <Button
          type="text"
          icon={<ArrowLeftRight className="h-4 w-4 text-slate-500" aria-hidden="true" />}
          onClick={() => void exitPortal()}
          className="h-9 px-3 text-slate-600 hover:!text-slate-900 whitespace-nowrap shrink-0"
        >
          Switch Portal
        </Button>
      </header>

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
        ) : subView.mode === 'create' || subView.mode === 'edit' ? (
          <div className="min-h-[calc(100vh-60px)] bg-white flex flex-col">
            <div className="sticky top-[60px] z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-10 h-14 flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => setSubView({ mode: 'list' })}
                className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap py-2"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Back to Filtered</span>
              </button>
              <span className="text-xs text-slate-500 whitespace-nowrap">
                {subView.mode === 'create' ? 'New FILTERED Job' : 'Editing FILTERED Job'}
              </span>
            </div>

            <div className="w-full max-w-[820px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 mb-2 mt-0">
                {subView.mode === 'create' ? 'Add New Job' : 'Edit Filtered Job'}
              </h1>
              <p className="text-sm text-slate-500 mb-6 mt-0">
                Fill in the job details, your AI edits, and tailored Overleaf document entries.
                Saving writes directly to Cloud Firestore in <strong>FILTERED</strong> status.
              </p>

              <Form
                form={jobForm}
                layout="vertical"
                onFinish={(vals) => void handleSaveJob(vals)}
                requiredMark={false}
                className="space-y-1"
              >
                <Form.Item
                  label={<span className="text-sm font-semibold text-slate-800">Job Title</span>}
                  name="title"
                  rules={[
                    { required: true, message: 'Enter the job title' },
                    { max: LIMITS.maxTitle, message: `Max ${LIMITS.maxTitle} characters` },
                  ]}
                >
                  <Input
                    size="large"
                    maxLength={LIMITS.maxTitle}
                    placeholder="e.g. Staff Frontend Engineer — Design Systems"
                  />
                </Form.Item>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Form.Item
                    label={<span className="text-sm font-medium text-slate-700">Company</span>}
                    name="company"
                    rules={[{ max: LIMITS.maxCompany }]}
                  >
                    <Input maxLength={LIMITS.maxCompany} placeholder="e.g. Northbeam Labs" />
                  </Form.Item>
                  <Form.Item
                    label={<span className="text-sm font-medium text-slate-700">Location</span>}
                    name="location"
                    rules={[{ max: LIMITS.maxLocation }]}
                  >
                    <Input maxLength={LIMITS.maxLocation} placeholder="e.g. Berlin, Germany" />
                  </Form.Item>
                  <Form.Item
                    label={<span className="text-sm font-medium text-slate-700">Work Mode</span>}
                    name="workMode"
                    rules={[{ max: LIMITS.maxWorkMode }]}
                  >
                    <Input maxLength={LIMITS.maxWorkMode} placeholder="e.g. Hybrid / Remote" />
                  </Form.Item>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Form.Item
                    label={
                      <span className="text-sm font-semibold text-slate-800">
                        Job Application URL
                      </span>
                    }
                    name="applicationUrl"
                    rules={[{ max: LIMITS.maxUrl, message: `Max ${LIMITS.maxUrl} characters` }]}
                  >
                    <Input
                      maxLength={LIMITS.maxUrl}
                      placeholder="https://company.com/careers/job-id"
                    />
                  </Form.Item>

                  <Form.Item
                    label={
                      <span className="text-sm font-semibold text-slate-800">Posted Date</span>
                    }
                    name="postedDate"
                    extra={
                      <span className="text-xs text-slate-400">
                        Optional · shown as DD/MM/YY, stored as YYYY-MM-DD
                      </span>
                    }
                    rules={[
                      {
                        pattern: /^(|\d{4}-\d{2}-\d{2})$/,
                        message: 'Pick a valid date',
                      },
                    ]}
                  >
                    <Input type="date" allowClear />
                  </Form.Item>
                </div>

                <Form.Item
                  label={
                    <span className="text-sm font-semibold text-slate-800">Job Description</span>
                  }
                  name="description"
                  rules={[
                    { required: true, message: 'Enter the job description' },
                    { max: LIMITS.maxDescription },
                  ]}
                >
                  <TextArea
                    rows={6}
                    maxLength={LIMITS.maxDescription}
                    placeholder="Paste or summarize the role description, responsibilities, and qualifications..."
                  />
                </Form.Item>

                <Form.Item
                  label={<span className="text-sm font-semibold text-slate-800">AI Edits</span>}
                  name="aiModifications"
                  rules={[
                    { required: true, message: 'Document the AI edits prepared for this job' },
                    { max: LIMITS.maxAiModifications },
                  ]}
                >
                  <TextArea
                    rows={5}
                    maxLength={LIMITS.maxAiModifications}
                    placeholder="List the overall strategy and tailoring edits prepared for this role..."
                  />
                </Form.Item>

                <section className="pt-6 mt-4 border-t border-slate-200 space-y-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 m-0">
                      Documents
                    </h2>
                    <p className="text-sm text-slate-500 mt-0.5 mb-0">
                      Attach up to {LIMITS.maxDocumentsPerJob} tailored Overleaf documents.
                    </p>
                  </div>

                  <Form.List name="documents">
                    {(fields, { add, remove }) => (
                      <div className="space-y-4">
                        {fields.map(({ key, name, ...restField }, index) => (
                          <div
                            key={key}
                            className="border border-slate-200 rounded-xl p-5 bg-[#F8FAFC] space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2 mb-3">
                              <span className="text-xs font-semibold text-slate-600">
                                Document {index + 1}
                              </span>
                              {fields.length > 1 && (
                                <Button
                                  type="text"
                                  size="small"
                                  danger
                                  icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                  onClick={() => remove(name)}
                                  className="h-8 px-2"
                                >
                                  Remove
                                </Button>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                              <Form.Item
                                {...restField}
                                name={[name, 'category']}
                                label="Document Type"
                                rules={[{ required: true, message: 'Select a type' }]}
                              >
                                <Select options={DOCUMENT_CATEGORY_OPTIONS} />
                              </Form.Item>

                              <Form.Item
                                {...restField}
                                name={[name, 'title']}
                                label="Template Title"
                                rules={[
                                  { required: true, message: 'Enter a document title' },
                                  { max: LIMITS.maxTitle },
                                ]}
                                className="sm:col-span-2"
                              >
                                <Input
                                  maxLength={LIMITS.maxTitle}
                                  placeholder="e.g. Tailored CV — Frontend Systems"
                                />
                              </Form.Item>
                            </div>

                            <Form.Item
                              {...restField}
                              name={[name, 'overleafUrl']}
                              label="Overleaf URL"
                              rules={[
                                { required: true, message: 'Paste the Overleaf URL' },
                                { max: LIMITS.maxUrl },
                              ]}
                            >
                              <Input
                                maxLength={LIMITS.maxUrl}
                                placeholder="https://www.overleaf.com/project/..."
                              />
                            </Form.Item>

                            <Form.Item
                              {...restField}
                              name={[name, 'description']}
                              label="Description / Changes Made"
                              rules={[{ max: LIMITS.maxDocDescription }]}
                              className="mb-0"
                            >
                              <TextArea
                                rows={3}
                                maxLength={LIMITS.maxDocDescription}
                                placeholder="Describe the exact changes made to this document..."
                              />
                            </Form.Item>
                          </div>
                        ))}

                        {fields.length < LIMITS.maxDocumentsPerJob && (
                          <Button
                            type="dashed"
                            block
                            icon={<Plus className="h-4 w-4" aria-hidden="true" />}
                            onClick={() =>
                              add({
                                category: 'others',
                                title: '',
                                overleafUrl: '',
                                description: '',
                              })
                            }
                            className="h-10"
                          >
                            Add Document
                          </Button>
                        )}
                      </div>
                    )}
                  </Form.List>
                </section>

                <div className="pt-8 mt-6 border-t border-slate-200 flex items-center justify-end gap-3">
                  <Button size="large" onClick={() => setSubView({ mode: 'list' })}>
                    Cancel
                  </Button>
                  <Button
                    type="primary"
                    htmlType="submit"
                    size="large"
                    loading={savingJob}
                    className="px-8"
                  >
                    Save Job
                  </Button>
                </div>
              </Form>
            </div>
          </div>
        ) : subView.mode === 'detail' && detailJob ? (
          <JobDetailView
            job={detailJob}
            actor="agent"
            onBack={() => setSubView({ mode: 'list' })}
            onEditJob={(j) => openEditView(j)}
            onPickUpQueuedJob={pickUpQueuedJob}
            onCompleteJob={async (id) => {
              const ok = await completeJob(id);
              if (ok) {
                setSubView({ mode: 'list' });
                setActiveTab('completed');
              }
              return ok;
            }}
            onRaiseAgentIssue={async (id, comment) => {
              const ok = await raiseAgentIssue(id, comment);
              if (ok) setActiveTab('issues');
              return ok;
            }}
            onPickUpIssue={pickUpIssue}
            onReplyAgentChanges={replyAgentIssueChanges}
            onAskAgentQuestion={askAgentIssueQuestion}
            onResolveIssue={async (id, actor) => {
              const ok = await resolveJobIssue(id, actor);
              if (ok) setActiveTab('queue');
              return ok;
            }}
            onSaveDocuments={updateJobDocuments}
            onPushUpdate={pushJobUpdate}
            onMarkIssueSeen={markJobIssueSeen}
          />
        ) : (
          <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-7 sm:py-8">
            <div className="mb-4">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 m-0">
                Agent Workspace
              </h1>
              <p className="text-xs text-slate-500 mt-1 mb-0">
                Linked to {user?.displayName || user?.email || 'your Google account'} · Synced live
                with User portal
              </p>
            </div>

            <Tabs
              activeKey={activeTab}
              onChange={(key) => setActiveTab(key as AgentTab)}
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
