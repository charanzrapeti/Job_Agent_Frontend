import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Empty,
  Form,
  Input,
  Popconfirm,
  Radio,
  Select,
  Spin,
  Table,
  Tabs,
} from 'antd';
import type { TableColumnsType } from 'antd';
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  Database,
  ExternalLink,
  Pencil,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { DOCUMENT_CATEGORY_LABELS, DOCUMENT_CATEGORY_OPTIONS } from '../store/seedData';
import { LIMITS, normalizePostedDate } from '../firebase/validators';
import type {
  AgentTab,
  CreateIssueInput,
  CreateOrUpdateJobInput,
  IssueRecord,
  IssueStatus,
  JobDocumentInput,
  JobRecord,
  QueueStatus,
  UpdateStatus,
} from '../types';
import {
  formatPostedLabel,
  formatSerial,
  formatTimestamp,
  IssueStatusText,
  QueueStatusText,
  UpdateStatusText,
} from './StatusIndicator';
import { IssueDetailView } from './IssueDetailView';

const { TextArea } = Input;

type AgentSubView =
  | { mode: 'list' }
  | { mode: 'create' }
  | { mode: 'edit'; jobId: string }
  | { mode: 'process'; jobId: string }
  | { mode: 'create-issue'; presetJobId?: string }
  | { mode: 'issue'; issueId: string };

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
    issues,
    dataLoading,
    cloudError,
    sampleSeeded,
    exitPortal,
    createJob,
    updateJob,
    deleteJob,
    updateJobDocuments,
    setQueueStatus,
    pushJobUpdate,
    createIssue,
    setIssueStatus,
    deleteIssue,
    loadSampleData,
  } = useAppStore();
  const { message, notification } = App.useApp();

  const [activeTab, setActiveTab] = useState<AgentTab>('assigned');
  const [subView, setSubView] = useState<AgentSubView>({ mode: 'list' });
  const [savingJob, setSavingJob] = useState(false);
  const [savingDocs, setSavingDocs] = useState(false);
  const [sendingUpdate, setSendingUpdate] = useState(false);
  const [submittingIssue, setSubmittingIssue] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [jobForm] = Form.useForm<CreateOrUpdateJobInput>();
  const [issueForm] = Form.useForm<CreateIssueInput>();
  const [updateForm] = Form.useForm<{
    status: Exclude<UpdateStatus, 'waiting'>;
    headline: string;
    summary: string;
  }>();
  const [processDocs, setProcessDocs] = useState<JobDocumentInput[]>([]);
  const seenReplyTimestamps = useRef<Record<string, string | null> | null>(null);

  useEffect(() => {
    if (
      !dataLoading &&
      (subView.mode === 'edit' || subView.mode === 'process') &&
      !jobs.some((j) => j.id === subView.jobId)
    ) {
      setSubView({ mode: 'list' });
      message.info('This job was rejected or deleted from Firestore.');
    }
  }, [dataLoading, jobs, subView, message]);

  useEffect(() => {
    if (
      !dataLoading &&
      subView.mode === 'issue' &&
      !issues.some((i) => i.id === subView.issueId)
    ) {
      setSubView({ mode: 'list' });
      message.info('This issue was deleted from Firestore.');
    }
  }, [dataLoading, issues, subView, message]);

  useEffect(() => {
    if (dataLoading) return;
    if (seenReplyTimestamps.current === null) {
      const initial: Record<string, string | null> = {};
      for (const iss of issues) initial[iss.id] = iss.repliedAt;
      seenReplyTimestamps.current = initial;
      return;
    }
    const prevMap = seenReplyTimestamps.current;
    for (const iss of issues) {
      const prevTs = prevMap[iss.id];
      if (iss.status === 'replied' && iss.repliedAt && iss.repliedAt !== prevTs) {
        notification.info({
          title: `User replied to Issue #${formatSerial(iss.serialNumber)}`,
          description: `Job #${formatSerial(iss.jobSerialNumber)} — ${iss.jobTitle}`,
          placement: 'topRight',
          duration: 6,
          onClick: () => {
            setActiveTab('issues');
            setSubView({ mode: 'issue', issueId: iss.id });
          },
        });
      }
      prevMap[iss.id] = iss.repliedAt;
    }
  }, [dataLoading, issues, notification]);

  const assignedJobs = useMemo(
    () => [...jobs].sort((a, b) => b.serialNumber - a.serialNumber),
    [jobs],
  );

  const pendingActionJobs = useMemo(
    () =>
      jobs
        .filter((j) => j.stage === 'queued')
        .sort((a, b) => {
          const rank: Record<QueueStatus, number> = { pending: 0, working: 1, done: 2 };
          if (rank[a.queueStatus] !== rank[b.queueStatus]) {
            return rank[a.queueStatus] - rank[b.queueStatus];
          }
          const ta = a.approvedAt ? new Date(a.approvedAt).getTime() : 0;
          const tb = b.approvedAt ? new Date(b.approvedAt).getTime() : 0;
          return tb - ta;
        }),
    [jobs],
  );

  const openCount = useMemo(
    () => pendingActionJobs.filter((j) => j.queueStatus !== 'done').length,
    [pendingActionJobs],
  );

  const unresolvedIssuesCount = useMemo(
    () => issues.filter((i) => i.status !== 'resolved').length,
    [issues],
  );

  const sortedIssues = useMemo(() => {
    const rank: Record<IssueStatus, number> = { replied: 0, open: 1, resolved: 2 };
    return [...issues].sort((a, b) => {
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      return b.serialNumber - a.serialNumber;
    });
  }, [issues]);

  const issueJobOptions = useMemo(() => {
    const ordered = [...jobs].sort((a, b) => {
      if (a.stage !== b.stage) return a.stage === 'queued' ? -1 : 1;
      return a.serialNumber - b.serialNumber;
    });
    return ordered.map((j) => ({
      value: j.id,
      label: `#${formatSerial(j.serialNumber)} — ${j.title}${j.company ? ` (${j.company})` : ''}`,
    }));
  }, [jobs]);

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

  const openProcessView = (job: JobRecord) => {
    setProcessDocs(
      job.documents.map((d) => ({
        id: d.id,
        category: d.category,
        title: d.title,
        overleafUrl: d.overleafUrl,
        description: d.description,
      })),
    );
    updateForm.resetFields();
    updateForm.setFieldsValue({
      status: 'update',
      headline: '',
      summary: '',
    });
    setSubView({ mode: 'process', jobId: job.id });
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
          message.success('Assigned job updated in Firestore');
          setSubView({ mode: 'list' });
          setActiveTab('assigned');
        }
      } else {
        const ok = await createJob(payload);
        if (ok) {
          message.success('Job saved to Firestore — live in User Filtered Jobs');
          setSubView({ mode: 'list' });
          setActiveTab('assigned');
        }
      }
    } finally {
      setSavingJob(false);
    }
  };

  const handleUpdateProcessDoc = (index: number, patch: Partial<JobDocumentInput>) => {
    setProcessDocs((prev) =>
      prev.map((doc, idx) => (idx === index ? { ...doc, ...patch } : doc)),
    );
  };

  const handleAddProcessDoc = () => {
    if (processDocs.length >= LIMITS.maxDocumentsPerJob) {
      message.warning(`Maximum ${LIMITS.maxDocumentsPerJob} documents per job.`);
      return;
    }
    setProcessDocs((prev) => [
      ...prev,
      {
        category: 'others',
        title: '',
        overleafUrl: '',
        description: '',
      },
    ]);
  };

  const handleRemoveProcessDoc = (index: number) => {
    setProcessDocs((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSaveProcessedDocs = async (jobId: string) => {
    setSavingDocs(true);
    try {
      const ok = await updateJobDocuments(jobId, processDocs);
      if (ok) message.success('Documents saved to Firestore');
    } finally {
      setSavingDocs(false);
    }
  };

  const handleStatusChange = async (jobId: string, nextStatus: QueueStatus) => {
    const ok = await setQueueStatus(jobId, nextStatus);
    if (ok) {
      const label =
        nextStatus === 'pending'
          ? 'Pending'
          : nextStatus === 'working'
            ? 'Working'
            : 'Done';
      message.success(`Status updated to ${label}`);
    }
  };

  const handlePushUpdate = async (
    jobId: string,
    values: {
      status: Exclude<UpdateStatus, 'waiting'>;
      headline: string;
      summary: string;
    },
  ) => {
    setSendingUpdate(true);
    try {
      const ok = await pushJobUpdate(jobId, values);
      if (ok) {
        message.success('Update pushed to User Updates tab via Firestore');
        updateForm.resetFields();
        updateForm.setFieldsValue({ status: 'update', headline: '', summary: '' });
      }
    } finally {
      setSendingUpdate(false);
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

  const openCreateIssueView = (presetJobId?: string) => {
    issueForm.resetFields();
    issueForm.setFieldsValue({
      jobId: presetJobId || pendingActionJobs[0]?.id || jobs[0]?.id,
      message: '',
    });
    setSubView({ mode: 'create-issue', presetJobId });
  };

  const handleSubmitIssue = async (values: CreateIssueInput) => {
    setSubmittingIssue(true);
    try {
      const ok = await createIssue(values);
      if (ok) {
        message.success('Issue submitted to User Issues tab');
        issueForm.resetFields();
        setSubView({ mode: 'list' });
        setActiveTab('issues');
      }
    } finally {
      setSubmittingIssue(false);
    }
  };

  const processingJob =
    subView.mode === 'process' ? jobs.find((j) => j.id === subView.jobId) || null : null;

  const selectedIssue =
    subView.mode === 'issue' ? issues.find((i) => i.id === subView.issueId) || null : null;

  const assignedColumns: TableColumnsType<JobRecord> = [
    {
      title: '#',
      dataIndex: 'serialNumber',
      key: 'serialNumber',
      width: 72,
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
      title: 'Stage',
      key: 'stage',
      width: 150,
      render: (_: unknown, record: JobRecord) =>
        record.stage === 'filtered' ? (
          <span className="text-sm text-slate-600 whitespace-nowrap">Filtered Jobs</span>
        ) : (
          <QueueStatusText status={record.queueStatus} />
        ),
    },
    {
      title: '',
      key: 'actions',
      width: 136,
      align: 'right',
      render: (_: unknown, record: JobRecord) => (
        <div className="inline-flex items-center gap-1">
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
            description="It will be removed from Firestore for both Agent and User portals."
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

  const pendingColumns: TableColumnsType<JobRecord> = [
    {
      title: '#',
      dataIndex: 'serialNumber',
      key: 'serialNumber',
      width: 72,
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
            {record.humanInputs
              ? `Human input: ${record.humanInputs}`
              : 'No additional human notes provided'}
          </div>
        </div>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'queueStatus',
      key: 'queueStatus',
      width: 132,
      render: (status: QueueStatus) => <QueueStatusText status={status} />,
    },
    {
      title: '',
      key: 'actions',
      width: 165,
      align: 'right',
      render: (_: unknown, record: JobRecord) => (
        <Button
          type={record.queueStatus === 'pending' ? 'primary' : 'default'}
          onClick={() => openProcessView(record)}
          className="h-9 px-4 whitespace-nowrap"
        >
          Review &amp; Process
        </Button>
      ),
    },
  ];

  const issueColumns: TableColumnsType<IssueRecord> = [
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
      title: 'Job ID',
      dataIndex: 'jobSerialNumber',
      key: 'jobSerialNumber',
      width: 92,
      render: (num: number) => (
        <span className="font-mono-num text-sm text-slate-600">#{formatSerial(num)}</span>
      ),
    },
    {
      title: 'Issue',
      dataIndex: 'jobTitle',
      key: 'jobTitle',
      render: (title: string, record: IssueRecord) => (
        <div className="min-w-0 max-w-xl">
          <div className="text-[15px] font-medium text-slate-900 leading-snug">{title}</div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">
            {record.status === 'replied' && record.userReply
              ? `Reply: ${record.userReply}`
              : record.message}
          </div>
        </div>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (status: IssueStatus) => <IssueStatusText status={status} />,
    },
    {
      title: '',
      key: 'actions',
      width: 148,
      align: 'right',
      render: (_: unknown, record: IssueRecord) => (
        <div className="inline-flex items-center justify-end gap-1">
          <Button
            type={record.status === 'replied' ? 'primary' : 'default'}
            onClick={() => setSubView({ mode: 'issue', issueId: record.id })}
            className="h-9 px-4 whitespace-nowrap"
          >
            View
          </Button>
          <Popconfirm
            title="Delete this issue?"
            description="Removes the issue from Firestore for both Agent and User."
            okText="Delete"
            okButtonProps={{ danger: true }}
            onConfirm={async () => {
              const ok = await deleteIssue(record.id);
              if (ok) message.success('Issue deleted from Firestore');
            }}
          >
            <Button
              type="text"
              size="small"
              aria-label={`Delete issue #${formatSerial(record.serialNumber)}`}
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

  const tabItems = [
    {
      key: 'assigned',
      label: (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span>Assigned Jobs</span>
          <span className="font-mono-num text-xs text-slate-400">{assignedJobs.length}</span>
        </span>
      ),
      children: (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-slate-500 m-0">
              Changes made here sync live via Cloud Firestore to the user&apos;s web &amp; Android
              Filtered Jobs tab.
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

          {assignedJobs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
              <Empty
                description="No jobs in Cloud Firestore yet. Add your first tailored job listing or load sample records."
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              >
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button type="primary" onClick={openCreateView}>
                    Add New Job
                  </Button>
                  {!sampleSeeded && (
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
                columns={assignedColumns}
                dataSource={assignedJobs}
                pagination={false}
                scroll={{ x: 560 }}
              />
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'pending',
      label: (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span>Pending Actions</span>
          <span
            className={`font-mono-num text-xs ${
              openCount > 0 ? 'font-semibold text-indigo-600' : 'text-slate-400'
            }`}
          >
            {openCount}
          </span>
        </span>
      ),
      children: (
        <div className="space-y-4">
          <p className="text-sm text-slate-500 m-0">
            Approved roles from the User portal arrive here in real time for human input review,
            document refinement, and application execution.
          </p>

          {pendingActionJobs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
              <Empty
                description="No pending actions yet. Approve a job in the User portal to queue it here."
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden job-table">
              <Table<JobRecord>
                rowKey="id"
                columns={pendingColumns}
                dataSource={pendingActionJobs}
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
          <span>Issues</span>
          <span
            className={`font-mono-num text-xs ${
              unresolvedIssuesCount > 0 ? 'font-semibold text-red-600' : 'text-slate-400'
            }`}
          >
            {unresolvedIssuesCount}
          </span>
        </span>
      ),
      children: (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-slate-500 m-0">
              Raise blockers or questions tied to a job so the user can reply directly from web or
              Android.
            </p>
            <Button
              type="primary"
              danger
              icon={<AlertCircle className="h-4 w-4" aria-hidden="true" />}
              disabled={jobs.length === 0}
              onClick={() => openCreateIssueView()}
              className="h-10 px-4 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Report Issue
            </Button>
          </div>

          {sortedIssues.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
              <Empty
                description={
                  jobs.length === 0
                    ? 'Add a job first before reporting an issue.'
                    : 'No issues reported yet. Click Report Issue if you hit a blocker while applying.'
                }
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden job-table">
              <Table<IssueRecord>
                rowKey="id"
                columns={issueColumns}
                dataSource={sortedIssues}
                pagination={false}
                scroll={{ x: 600 }}
              />
            </div>
          )}
        </div>
      ),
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
                <span>Back to Assigned Jobs</span>
              </button>
              <span className="text-xs text-slate-500 whitespace-nowrap">
                {subView.mode === 'create' ? 'New Filtered Job' : 'Editing Assigned Job'}
              </span>
            </div>

            <div className="w-full max-w-[820px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 mb-2 mt-0">
                {subView.mode === 'create' ? 'Add New Job' : 'Edit Assigned Job'}
              </h1>
              <p className="text-sm text-slate-500 mb-8 mt-0">
                Fill in the job details, your AI edits, and tailored Overleaf document entries.
                Saving writes directly to Cloud Firestore.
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
                        Optional · shown as DD/MM/YY, stored as YYYY-MM-DD for filtering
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
                      Attach up to {LIMITS.maxDocumentsPerJob} tailored Overleaf documents with type,
                      title, URL, and exact changes made (skills tailored, retired, or reordered).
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
                                placeholder="Describe the exact changes made to this document (e.g. skills added, skills retired, sections reordered)..."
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
        ) : subView.mode === 'process' && processingJob ? (
          <div className="min-h-[calc(100vh-60px)] bg-white flex flex-col">
            <div className="sticky top-[60px] z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-10 h-14 flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => setSubView({ mode: 'list' })}
                className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap py-2"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Back to Pending Actions</span>
              </button>
              <div className="flex items-center gap-3 shrink-0">
                <Button
                  danger
                  size="small"
                  icon={<AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => openCreateIssueView(processingJob.id)}
                  className="h-8 px-3 whitespace-nowrap"
                >
                  Report Issue
                </Button>
                <QueueStatusText status={processingJob.queueStatus} />
              </div>
            </div>

            <div className="w-full max-w-[820px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-8">
              <section className="space-y-2 pb-6 border-b border-slate-200">
                <span className="font-mono-num text-xs text-slate-500">
                  #{formatSerial(processingJob.serialNumber)} · Approved{' '}
                  {formatTimestamp(processingJob.approvedAt)}
                </span>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 m-0 leading-tight">
                  {processingJob.title}
                </h1>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-500">
                  <span>{processingJob.company}</span>
                  <span aria-hidden="true">·</span>
                  <span>{processingJob.location}</span>
                  <span aria-hidden="true">·</span>
                  <span>{processingJob.workMode}</span>
                  {formatPostedLabel(processingJob.postedDate) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num text-xs font-medium text-indigo-600">
                        {formatPostedLabel(processingJob.postedDate)}
                      </span>
                    </>
                  )}
                </div>
                {processingJob.applicationUrl && (
                  <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span className="text-slate-500 shrink-0">Application Link:</span>
                    <a
                      href={processingJob.applicationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-indigo-600 hover:text-indigo-800 hover:underline font-medium break-all"
                    >
                      <span>{processingJob.applicationUrl}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </section>

              <section className="bg-indigo-50/45 border border-indigo-200/80 rounded-lg p-5 space-y-2">
                <h2 className="font-display text-sm font-semibold text-indigo-950 m-0">
                  Human Inputs to Incorporate
                </h2>
                <p className="text-[15px] text-slate-800 m-0 leading-relaxed whitespace-pre-line">
                  {processingJob.humanInputs ||
                    'No extra feedback entered by the user — proceed with the approved AI edits.'}
                </p>
              </section>

              <section className="space-y-3 pt-2">
                <h2 className="font-display text-base font-semibold text-slate-900 m-0">
                  Execution Status
                </h2>
                <p className="text-sm text-slate-500 m-0">
                  Changes sync immediately to the User&apos;s Queue tab.
                </p>
                <Radio.Group
                  value={processingJob.queueStatus}
                  onChange={(e) => void handleStatusChange(processingJob.id, e.target.value)}
                  optionType="button"
                  buttonStyle="solid"
                  size="large"
                  options={[
                    { value: 'pending', label: 'Pending' },
                    { value: 'working', label: 'Working' },
                    { value: 'done', label: 'Done' },
                  ]}
                />
              </section>

              <section className="space-y-4 pt-6 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 m-0">
                      Documents (Overleaf)
                    </h2>
                    <p className="text-sm text-slate-500 mt-0.5 mb-0">
                      Update links or document descriptions after incorporating human feedback.
                    </p>
                  </div>
                  <Button
                    size="small"
                    icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={handleAddProcessDoc}
                    disabled={processDocs.length >= LIMITS.maxDocumentsPerJob}
                    className="h-9 px-3"
                  >
                    Add Document
                  </Button>
                </div>

                {processDocs.length === 0 ? (
                  <div className="border border-slate-200 rounded-lg p-5 text-sm text-slate-500 bg-[#F8FAFC]">
                    No documents attached yet. Click &ldquo;Add Document&rdquo; to attach one.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {processDocs.map((doc, index) => (
                      <div
                        key={doc.id || `pdoc-${index}`}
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
                              onClick={() => handleRemoveProcessDoc(index)}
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
                                handleUpdateProcessDoc(index, { category: val })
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
                                handleUpdateProcessDoc(index, { title: e.target.value })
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
                              handleUpdateProcessDoc(index, { overleafUrl: e.target.value })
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
                              handleUpdateProcessDoc(index, { description: e.target.value })
                            }
                            placeholder="Note exact edits made, skills emphasized, or skills retired..."
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <Button
                  type="primary"
                  loading={savingDocs}
                  onClick={() => void handleSaveProcessedDocs(processingJob.id)}
                >
                  Save Documents
                </Button>
              </section>

              <section className="space-y-4 pt-6 border-t border-slate-200">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 mb-2 mt-0">
                    AI Edits Summary
                  </h3>
                  <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-4 text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                    {processingJob.aiModifications}
                  </div>
                </div>
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 mb-2 mt-0">
                    Job Description
                  </h3>
                  <div className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
                    {processingJob.description}
                  </div>
                </div>
              </section>

              <section className="space-y-4 pt-6 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 m-0">
                      Send Status Update to User
                    </h2>
                    <p className="text-sm text-slate-500 mt-0.5 mb-0">
                      Posts to the User&apos;s Updates tab with server date and time.
                    </p>
                  </div>
                  <UpdateStatusText status={processingJob.update.status} />
                </div>

                <Form
                  form={updateForm}
                  layout="vertical"
                  onFinish={(vals) => void handlePushUpdate(processingJob.id, vals)}
                  requiredMark={false}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Form.Item label="Update Status" name="status" rules={[{ required: true }]}>
                      <Select
                        options={[
                          { value: 'update', label: 'New Update' },
                          { value: 'interview', label: 'Interview' },
                          { value: 'rejected', label: 'Rejected' },
                        ]}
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
                        placeholder="e.g. Interview invitation received"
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
                      placeholder="Summarize the email received from the company..."
                    />
                  </Form.Item>
                  <Button
                    type="primary"
                    htmlType="submit"
                    loading={sendingUpdate}
                    icon={<Send className="h-4 w-4" aria-hidden="true" />}
                    className="h-10 px-5"
                  >
                    Push Update to User
                  </Button>
                </Form>
              </section>
            </div>
          </div>
        ) : subView.mode === 'create-issue' ? (
          <div className="min-h-[calc(100vh-60px)] bg-white flex flex-col">
            <div className="sticky top-[60px] z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-10 h-14 flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => setSubView({ mode: 'list' })}
                className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap py-2"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Back to Issues</span>
              </button>
              <span className="text-xs font-medium text-red-600 whitespace-nowrap">New Issue</span>
            </div>

            <div className="w-full max-w-[760px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 mb-2 mt-0">
                Report Issue to User
              </h1>
              <p className="text-sm text-slate-500 mb-8 mt-0">
                Select the related job and explain the blocker or question. It will appear live in
                the User&apos;s Issues tab on web and Android.
              </p>

              <Form
                form={issueForm}
                layout="vertical"
                onFinish={(vals) => void handleSubmitIssue(vals)}
                requiredMark={false}
              >
                <Form.Item
                  label={<span className="text-sm font-semibold text-slate-800">Related Job</span>}
                  name="jobId"
                  rules={[{ required: true, message: 'Select the related job' }]}
                >
                  <Select
                    size="large"
                    showSearch
                    optionFilterProp="label"
                    placeholder="Select job by #ID or title"
                    options={issueJobOptions}
                  />
                </Form.Item>

                <Form.Item
                  label={
                    <span className="text-sm font-semibold text-slate-800">Issue Details</span>
                  }
                  name="message"
                  rules={[
                    { required: true, message: 'Describe the issue for the user' },
                    { max: LIMITS.maxIssueMessage },
                  ]}
                >
                  <TextArea
                    rows={6}
                    maxLength={LIMITS.maxIssueMessage}
                    placeholder="Describe the problem you encountered while applying (e.g. required question, missing document, salary expectation, account login prompt)..."
                  />
                </Form.Item>

                <div className="pt-6 mt-4 border-t border-slate-200 flex items-center justify-end gap-3">
                  <Button size="large" onClick={() => setSubView({ mode: 'list' })}>
                    Cancel
                  </Button>
                  <Button
                    type="primary"
                    danger
                    htmlType="submit"
                    size="large"
                    loading={submittingIssue}
                    icon={<Send className="h-4 w-4" aria-hidden="true" />}
                    className="px-7"
                  >
                    Submit to User
                  </Button>
                </div>
              </Form>
            </div>
          </div>
        ) : subView.mode === 'issue' && selectedIssue ? (
          <IssueDetailView
            issue={selectedIssue}
            mode="agent"
            hasRelatedJob={jobs.some((j) => j.id === selectedIssue.jobId)}
            onBack={() => setSubView({ mode: 'list' })}
            onOpenRelatedJob={() => {
              const related = jobs.find((j) => j.id === selectedIssue.jobId);
              if (!related) return;
              if (related.stage === 'queued') {
                openProcessView(related);
              } else {
                openEditView(related);
              }
            }}
            onSetStatus={setIssueStatus}
            onDelete={deleteIssue}
          />
        ) : (
          <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-7 sm:py-8">
            <div className="mb-4">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 m-0">
                Agent Workspace
              </h1>
              <p className="text-xs text-slate-500 mt-1 mb-0">
                Linked to {user?.displayName || user?.email || 'your Google account'} · Synced live
                with User web &amp; Android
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
