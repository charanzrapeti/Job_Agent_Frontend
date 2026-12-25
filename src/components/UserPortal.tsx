import { useEffect, useMemo, useRef, useState } from 'react';
import { App, Button, Drawer, Empty, Popconfirm, Table, Tabs } from 'antd';
import type { TableColumnsType } from 'antd';
import {
  BellRing,
  Briefcase,
  ChevronRight,
  FileText,
  LogOut,
  Menu,
  RotateCcw,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type { JobRecord, QueueStatus, UserJobsTab, UserPage } from '../types';
import {
  formatSerial,
  formatTimestamp,
  QueueStatusText,
  UpdateStatusText,
} from './StatusIndicator';
import { JobDetailView } from './JobDetailView';
import { MyDocumentsView } from './MyDocumentsView';

const TAB_ORDER: UserJobsTab[] = ['filtered', 'queue', 'updates'];

export function UserPortal() {
  const {
    jobs,
    logout,
    updateHumanInputs,
    approveJob,
    rejectJob,
    simulateRandomUpdate,
    markUpdateRead,
    markAllUpdatesRead,
    resetDemoData,
  } = useAppStore();
  const { notification, message } = App.useApp();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activePage, setActivePage] = useState<UserPage>('jobs');
  const [activeTab, setActiveTab] = useState<UserJobsTab>('filtered');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [queueFilter, setQueueFilter] = useState<'all' | QueueStatus>('all');
  const [expandedUpdateId, setExpandedUpdateId] = useState<string | null>(null);

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const seenUpdateTimestamps = useRef<Record<string, string | null>>({});

  // Clear open detail view automatically if the job was deleted from another tab (e.g. Agent)
  useEffect(() => {
    if (selectedJobId && !jobs.some((j) => j.id === selectedJobId)) {
      setSelectedJobId(null);
      message.info('This job was removed from the shared list.');
    }
  }, [jobs, selectedJobId, message]);

  // Trigger popup notification whenever a NEW update arrives (local simulate OR real-time from Agent tab)
  useEffect(() => {
    const prevMap = seenUpdateTimestamps.current;
    const isInitialMount = Object.keys(prevMap).length === 0;

    for (const job of jobs) {
      const nextTs = job.update.updatedAt;
      const prevTs = prevMap[job.id];
      if (!isInitialMount && nextTs && nextTs !== prevTs && job.update.status !== 'waiting') {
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
            setActivePage('jobs');
            setSelectedJobId(null);
            setActiveTab('updates');
            setExpandedUpdateId(job.id);
            markUpdateRead(job.id);
          },
        });
      }
      prevMap[job.id] = nextTs;
    }
  }, [jobs, notification, markUpdateRead]);

  const filteredJobs = useMemo(
    () =>
      jobs
        .filter((j) => j.stage === 'filtered')
        .sort((a, b) => a.serialNumber - b.serialNumber),
    [jobs],
  );

  const queuedJobs = useMemo(() => {
    const list = jobs
      .filter((j) => j.stage === 'queued')
      .sort((a, b) => {
        const ta = a.approvedAt ? new Date(a.approvedAt).getTime() : 0;
        const tb = b.approvedAt ? new Date(b.approvedAt).getTime() : 0;
        return tb - ta;
      });
    if (queueFilter === 'all') return list;
    return list.filter((j) => j.queueStatus === queueFilter);
  }, [jobs, queueFilter]);

  const allQueuedCount = useMemo(
    () => jobs.filter((j) => j.stage === 'queued').length,
    [jobs],
  );

  const updateRows = useMemo(() => {
    return [...jobs].sort((a, b) => {
      const aHasUpdate = a.update.status !== 'waiting' && Boolean(a.update.updatedAt);
      const bHasUpdate = b.update.status !== 'waiting' && Boolean(b.update.updatedAt);
      if (aHasUpdate && !bHasUpdate) return -1;
      if (!aHasUpdate && bHasUpdate) return 1;
      if (aHasUpdate && bHasUpdate) {
        return (
          new Date(b.update.updatedAt!).getTime() - new Date(a.update.updatedAt!).getTime()
        );
      }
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

  const handleApprove = (id: string, humanInputs: string) => {
    const approved = approveJob(id, humanInputs);
    if (approved) {
      message.success('Approved — sent to Queue and Agent Pending Actions');
      setSelectedJobId(null);
      setActiveTab('queue');
      setQueueFilter('all');
    }
  };

  const handleReject = (id: string) => {
    const removed = rejectJob(id);
    if (removed) {
      message.success('Job rejected and deleted for both User and Agent');
      if (selectedJobId === id) {
        setSelectedJobId(null);
      }
    }
  };

  const handleSimulateUpdate = () => {
    const updated = simulateRandomUpdate();
    if (!updated) {
      message.info('No jobs available to update yet.');
      return;
    }
    setExpandedUpdateId(updated.id);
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
      title: '',
      key: 'actions',
      width: 228,
      align: 'right',
      render: (_: unknown, record: JobRecord) => (
        <div className="inline-flex items-center justify-end gap-2">
          <Popconfirm
            title="Reject and delete this job?"
            description="It will be removed from both User and Agent portals."
            okText="Reject & Delete"
            okButtonProps={{ danger: true }}
            onConfirm={() => handleReject(record.id)}
          >
            <Button
              danger
              type="text"
              className="h-9 px-3 whitespace-nowrap"
            >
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
      dataIndex: 'queueStatus',
      key: 'queueStatus',
      width: 132,
      render: (status: QueueStatus) => <QueueStatusText status={status} />,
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

  const tabItems = [
    {
      key: 'filtered',
      label: (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span>Filtered Jobs</span>
          <span className="font-mono-num text-xs text-slate-400">{filteredJobs.length}</span>
        </span>
      ),
      children:
        filteredJobs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
            <Empty
              description="No jobs waiting in Filtered Jobs right now."
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            >
              <Button onClick={() => setActiveTab('queue')}>Go to Queue</Button>
            </Empty>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden job-table">
            <Table<JobRecord>
              rowKey="id"
              columns={filteredColumns}
              dataSource={filteredJobs}
              pagination={false}
              scroll={{ x: 600 }}
            />
          </div>
        ),
    },
    {
      key: 'queue',
      label: (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span>Queue</span>
          <span className="font-mono-num text-xs text-slate-400">{allQueuedCount}</span>
        </span>
      ),
      children: (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
              {(
                [
                  { value: 'all', label: 'All' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'working', label: 'Working' },
                  { value: 'done', label: 'Done' },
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
              Updated live by your agent
            </span>
          </div>

          {queuedJobs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
              <Empty
                description={
                  queueFilter === 'all'
                    ? 'No jobs in the queue yet. Approve a role from Filtered Jobs to start.'
                    : `No jobs currently in "${queueFilter}" status.`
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
                dataSource={queuedJobs}
                pagination={false}
                scroll={{ x: 600 }}
              />
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'updates',
      label: (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span>Updates</span>
          {unreadUpdatesCount > 0 && (
            <span className="font-mono-num text-xs font-semibold text-indigo-600">
              {unreadUpdatesCount}
            </span>
          )}
        </span>
      ),
      children: (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500 m-0">
              Newest email updates appear at the top with date and time.
            </p>
            <div className="flex items-center gap-2">
              {unreadUpdatesCount > 0 && (
                <Button
                  type="text"
                  size="small"
                  onClick={markAllUpdatesRead}
                  className="text-slate-600 hover:!text-slate-900 whitespace-nowrap"
                >
                  Mark all read
                </Button>
              )}
              <Button
                type="text"
                size="small"
                icon={<BellRing className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={handleSimulateUpdate}
                className="text-slate-500 hover:!text-indigo-700 whitespace-nowrap"
                title="Preview an incoming email status notification"
              >
                Simulate Update
              </Button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {updateRows.length === 0 ? (
              <div className="py-16 px-6">
                <Empty description="No tracked jobs yet." image={Empty.PRESENTED_IMAGE_SIMPLE} />
              </div>
            ) : (
              updateRows.map((job) => {
                const isExpanded = expandedUpdateId === job.id;
                const hasUpdate = job.update.status !== 'waiting';
                return (
                  <div
                    key={job.id}
                    className={`transition-colors ${hasUpdate && !job.update.read ? 'bg-indigo-50/35' : 'bg-white'}`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedUpdateId(isExpanded ? null : job.id);
                        if (!job.update.read) markUpdateRead(job.id);
                      }}
                      className="w-full text-left px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono-num text-xs text-slate-400 shrink-0">
                            {formatSerial(job.serialNumber)}
                          </span>
                          <span
                            className={`text-[15px] leading-snug ${
                              hasUpdate && !job.update.read
                                ? 'font-semibold text-slate-900'
                                : 'font-medium text-slate-900'
                            }`}
                          >
                            {job.title}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 pl-7 flex flex-wrap items-center gap-x-2">
                          <span>{job.company}</span>
                          <span aria-hidden="true">·</span>
                          <span>{job.update.headline}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-5 shrink-0 pl-7 sm:pl-0">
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

                    {isExpanded && (
                      <div className="px-4 sm:px-6 pb-5 pt-1 pl-11 sm:pl-13 border-t border-slate-100 bg-slate-50/50 space-y-3">
                        <p className="text-sm text-slate-700 m-0 leading-relaxed">
                          {job.update.summary}
                        </p>
                        <Button
                          size="small"
                          onClick={() => setSelectedJobId(job.id)}
                          className="h-8 px-3"
                        >
                          Open Job Details
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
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
          icon={<LogOut className="h-4 w-4 text-slate-500" aria-hidden="true" />}
          onClick={logout}
          className="h-9 px-3 text-slate-600 hover:!text-slate-900 whitespace-nowrap shrink-0"
        >
          Sign Out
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
        </nav>

        <div className="pt-4 border-t border-slate-200 space-y-1">
          <button
            type="button"
            onClick={() => {
              resetDemoData();
              setDrawerOpen(false);
              setSelectedJobId(null);
              message.success('Sample data restored');
            }}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Reset sample data</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              logout();
            }}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </Drawer>

      <main className="flex-1">
        {activePage === 'documents' ? (
          <MyDocumentsView />
        ) : selectedJob ? (
          <JobDetailView
            job={selectedJob}
            onBack={() => setSelectedJobId(null)}
            onSaveHumanInputs={updateHumanInputs}
            onApprove={handleApprove}
            onReject={handleReject}
          />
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
