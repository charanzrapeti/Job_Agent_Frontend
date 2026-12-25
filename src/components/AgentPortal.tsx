import { useEffect, useMemo, useState } from 'react';
import {
  App,
  Button,
  Empty,
  Form,
  Input,
  Popconfirm,
  Radio,
  Select,
  Table,
  Tabs,
} from 'antd';
import type { TableColumnsType } from 'antd';
import {
  ArrowLeft,
  ExternalLink,
  LogOut,
  Pencil,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { DOCUMENT_CATEGORY_LABELS, DOCUMENT_CATEGORY_OPTIONS } from '../store/seedData';
import type {
  AgentTab,
  CreateOrUpdateJobInput,
  JobDocumentInput,
  JobRecord,
  QueueStatus,
  UpdateStatus,
} from '../types';
import {
  formatSerial,
  formatTimestamp,
  QueueStatusText,
  UpdateStatusText,
} from './StatusIndicator';

const { TextArea } = Input;

type AgentSubView =
  | { mode: 'list' }
  | { mode: 'create' }
  | { mode: 'edit'; jobId: string }
  | { mode: 'process'; jobId: string };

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
    jobs,
    logout,
    createJob,
    updateJob,
    deleteJob,
    updateJobDocuments,
    setQueueStatus,
    pushJobUpdate,
  } = useAppStore();
  const { message } = App.useApp();

  const [activeTab, setActiveTab] = useState<AgentTab>('assigned');
  const [subView, setSubView] = useState<AgentSubView>({ mode: 'list' });
  const [jobForm] = Form.useForm<CreateOrUpdateJobInput>();
  const [updateForm] = Form.useForm<{
    status: Exclude<UpdateStatus, 'waiting'>;
    headline: string;
    summary: string;
  }>();
  const [processDocs, setProcessDocs] = useState<JobDocumentInput[]>([]);

  // If the currently edited/processed job is deleted from another tab (e.g., User rejects it), return cleanly
  useEffect(() => {
    if (
      (subView.mode === 'edit' || subView.mode === 'process') &&
      !jobs.some((j) => j.id === subView.jobId)
    ) {
      setSubView({ mode: 'list' });
      message.info('This job was rejected or deleted from the shared list.');
    }
  }, [jobs, subView, message]);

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

  const handleSaveJob = (values: CreateOrUpdateJobInput) => {
    const cleanDocs = (values.documents || []).filter(
      (d) => d && (d.title?.trim() || d.overleafUrl?.trim()),
    );
    if (cleanDocs.length === 0) {
      message.warning('Add at least one document with a title and Overleaf URL.');
      return;
    }

    const payload: CreateOrUpdateJobInput = {
      ...values,
      documents: cleanDocs,
    };

    if (subView.mode === 'edit') {
      updateJob(subView.jobId, payload);
      message.success('Assigned job updated — synced live to User portal');
    } else {
      createJob(payload);
      message.success('Job saved and added to User Filtered Jobs');
    }
    setSubView({ mode: 'list' });
    setActiveTab('assigned');
  };

  const handleUpdateProcessDoc = (
    index: number,
    patch: Partial<JobDocumentInput>,
  ) => {
    setProcessDocs((prev) =>
      prev.map((doc, idx) => (idx === index ? { ...doc, ...patch } : doc)),
    );
  };

  const handleAddProcessDoc = () => {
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

  const handleSaveProcessedDocs = (jobId: string) => {
    updateJobDocuments(jobId, processDocs);
    message.success('Documents saved — synced live to User portal');
  };

  const handleStatusChange = (jobId: string, nextStatus: QueueStatus) => {
    setQueueStatus(jobId, nextStatus);
    const label =
      nextStatus === 'pending'
        ? 'Pending'
        : nextStatus === 'working'
          ? 'Working'
          : 'Done';
    message.success(`Status updated to ${label}`);
  };

  const handlePushUpdate = (
    jobId: string,
    values: {
      status: Exclude<UpdateStatus, 'waiting'>;
      headline: string;
      summary: string;
    },
  ) => {
    pushJobUpdate(jobId, values);
    message.success('Update pushed to User Updates tab');
    updateForm.resetFields();
    updateForm.setFieldsValue({ status: 'update', headline: '', summary: '' });
  };

  const processingJob =
    subView.mode === 'process' ? jobs.find((j) => j.id === subView.jobId) || null : null;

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
            description="It will be removed from both Agent and User portals."
            okText="Delete"
            okButtonProps={{ danger: true }}
            onConfirm={() => {
              deleteJob(record.id);
              message.success('Job deleted for both portals');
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
              Changes made here sync in real time with the user&apos;s Filtered Jobs tab.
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
                description="No jobs created yet. Add your first tailored job listing."
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              >
                <Button type="primary" onClick={openCreateView}>
                  Add New Job
                </Button>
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
            Approved roles from the User portal arrive here for human input review, document
            refinement, and application execution.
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
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="sticky top-0 z-30 h-[60px] bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
        <span className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          JobPulse Agent
        </span>

        <Button
          type="text"
          icon={<LogOut className="h-4 w-4 text-slate-500" aria-hidden="true" />}
          onClick={logout}
          className="h-9 px-3 text-slate-600 hover:!text-slate-900 whitespace-nowrap shrink-0"
        >
          Sign Out
        </Button>
      </header>

      <main className="flex-1">
        {subView.mode === 'create' || subView.mode === 'edit' ? (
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
                Saving updates both Agent and User portals immediately.
              </p>

              <Form
                form={jobForm}
                layout="vertical"
                onFinish={handleSaveJob}
                requiredMark={false}
                className="space-y-1"
              >
                <Form.Item
                  label={<span className="text-sm font-semibold text-slate-800">Job Title</span>}
                  name="title"
                  rules={[{ required: true, message: 'Enter the job title' }]}
                >
                  <Input size="large" placeholder="e.g. Staff Frontend Engineer — Design Systems" />
                </Form.Item>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Form.Item
                    label={<span className="text-sm font-medium text-slate-700">Company</span>}
                    name="company"
                  >
                    <Input placeholder="e.g. Northbeam Labs" />
                  </Form.Item>
                  <Form.Item
                    label={<span className="text-sm font-medium text-slate-700">Location</span>}
                    name="location"
                  >
                    <Input placeholder="e.g. Berlin, Germany" />
                  </Form.Item>
                  <Form.Item
                    label={<span className="text-sm font-medium text-slate-700">Work Mode</span>}
                    name="workMode"
                  >
                    <Input placeholder="e.g. Hybrid / Remote" />
                  </Form.Item>
                </div>

                <Form.Item
                  label={
                    <span className="text-sm font-semibold text-slate-800">Job Description</span>
                  }
                  name="description"
                  rules={[{ required: true, message: 'Enter the job description' }]}
                >
                  <TextArea
                    rows={6}
                    placeholder="Paste or summarize the role description, responsibilities, and qualifications..."
                  />
                </Form.Item>

                <Form.Item
                  label={<span className="text-sm font-semibold text-slate-800">AI Edits</span>}
                  name="aiModifications"
                  rules={[
                    { required: true, message: 'Document the AI edits prepared for this job' },
                  ]}
                >
                  <TextArea
                    rows={5}
                    placeholder="List the overall strategy and tailoring edits prepared for this role..."
                  />
                </Form.Item>

                {/* Structured Document Entries matching My Documents fields */}
                <section className="pt-6 mt-4 border-t border-slate-200 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-semibold text-slate-900 m-0">
                        Documents
                      </h2>
                      <p className="text-sm text-slate-500 mt-0.5 mb-0">
                        Attach each tailored Overleaf document with its type, title, URL, and exact
                        changes made (skills tailored, retired, or reordered).
                      </p>
                    </div>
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
                                rules={[{ required: true, message: 'Enter a document title' }]}
                                className="sm:col-span-2"
                              >
                                <Input placeholder="e.g. Tailored CV — Frontend Systems" />
                              </Form.Item>
                            </div>

                            <Form.Item
                              {...restField}
                              name={[name, 'overleafUrl']}
                              label="Overleaf URL"
                              rules={[{ required: true, message: 'Paste the Overleaf URL' }]}
                            >
                              <Input placeholder="https://www.overleaf.com/project/..." />
                            </Form.Item>

                            <Form.Item
                              {...restField}
                              name={[name, 'description']}
                              label="Description / Changes Made"
                              className="mb-0"
                            >
                              <TextArea
                                rows={3}
                                placeholder="Describe the exact changes made to this document (e.g. skills added, skills retired, sections reordered)..."
                              />
                            </Form.Item>
                          </div>
                        ))}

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
                      </div>
                    )}
                  </Form.List>
                </section>

                <div className="pt-8 mt-6 border-t border-slate-200 flex items-center justify-end gap-3">
                  <Button size="large" onClick={() => setSubView({ mode: 'list' })}>
                    Cancel
                  </Button>
                  <Button type="primary" htmlType="submit" size="large" className="px-8">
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
              <QueueStatusText status={processingJob.queueStatus} />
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
                <p className="text-sm text-slate-500 m-0">
                  {processingJob.company} · {processingJob.location} · {processingJob.workMode}
                </p>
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
                  onChange={(e) => handleStatusChange(processingJob.id, e.target.value)}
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

              {/* Structured Document Editor in Pending Actions */}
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

                <Button type="primary" onClick={() => handleSaveProcessedDocs(processingJob.id)}>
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
                      Posts to the User&apos;s Updates tab with the current date and time.
                    </p>
                  </div>
                  <UpdateStatusText status={processingJob.update.status} />
                </div>

                <Form
                  form={updateForm}
                  layout="vertical"
                  onFinish={(vals) => handlePushUpdate(processingJob.id, vals)}
                  requiredMark={false}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Form.Item
                      label="Update Status"
                      name="status"
                      rules={[{ required: true }]}
                    >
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
                      rules={[{ required: true, message: 'Enter a short headline' }]}
                      className="sm:col-span-2"
                    >
                      <Input placeholder="e.g. Interview invitation received" />
                    </Form.Item>
                  </div>
                  <Form.Item
                    label="Email Summary"
                    name="summary"
                    rules={[{ required: true, message: 'Enter the parsed message summary' }]}
                  >
                    <TextArea
                      rows={3}
                      placeholder="Summarize the email received from the company..."
                    />
                  </Form.Item>
                  <Button
                    type="primary"
                    htmlType="submit"
                    icon={<Send className="h-4 w-4" aria-hidden="true" />}
                    className="h-10 px-5"
                  >
                    Push Update to User
                  </Button>
                </Form>
              </section>
            </div>
          </div>
        ) : (
          <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-7 sm:py-8">
            <div className="mb-4">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 m-0">
                Agent Workspace
              </h1>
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
