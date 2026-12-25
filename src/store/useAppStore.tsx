import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  INITIAL_JOBS,
  INITIAL_MASTER_DOCUMENTS,
  LEGACY_STORAGE_KEY,
  SESSION_ROLE_KEY,
  SIMULATED_UPDATE_POOL,
  STORAGE_KEY,
  SYNC_CHANNEL_NAME,
} from './seedData';
import type {
  CreateOrUpdateJobInput,
  DocumentCategory,
  JobDocument,
  JobDocumentInput,
  JobRecord,
  MasterDocument,
  PushUpdateInput,
  QueueStatus,
  SharedDataSnapshot,
  UserRole,
} from '../types';

const CURRENT_VERSION = 2;

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function normalizeCategory(raw: string | undefined): DocumentCategory {
  if (raw === 'cv' || raw === 'motivation_letter' || raw === 'others') return raw;
  return 'others';
}

function buildDocuments(inputs: JobDocumentInput[]): JobDocument[] {
  return inputs
    .filter((d) => d && (d.title?.trim() || d.overleafUrl?.trim()))
    .map((doc, idx) => ({
      id: doc.id?.trim() || `jdoc-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      category: normalizeCategory(doc.category),
      title:
        doc.title?.trim() ||
        (doc.category === 'cv'
          ? 'Tailored CV'
          : doc.category === 'motivation_letter'
            ? 'Motivation Letter'
            : 'Supporting Document'),
      overleafUrl: normalizeUrl(doc.overleafUrl || ''),
      description: (doc.description || '').trim(),
    }));
}

// Migrates any v1 job entries that only had overleafCvUrl / overleafCoverLetterUrl
function migrateJob(raw: Record<string, unknown>): JobRecord {
  const existingDocs = Array.isArray(raw.documents)
    ? (raw.documents as JobDocumentInput[])
    : [];

  let documents: JobDocument[] = buildDocuments(existingDocs);

  if (documents.length === 0) {
    const legacyCv = typeof raw.overleafCvUrl === 'string' ? raw.overleafCvUrl : '';
    const legacyLetter =
      typeof raw.overleafCoverLetterUrl === 'string' ? raw.overleafCoverLetterUrl : '';
    const migratedInputs: JobDocumentInput[] = [];
    if (legacyCv) {
      migratedInputs.push({
        id: `${String(raw.id || 'job')}-cv`,
        category: 'cv',
        title: `Tailored CV — ${String(raw.company || raw.title || 'Application')}`,
        overleafUrl: legacyCv,
        description: '',
      });
    }
    if (legacyLetter) {
      migratedInputs.push({
        id: `${String(raw.id || 'job')}-letter`,
        category: 'motivation_letter',
        title: `Motivation Letter — ${String(raw.company || raw.title || 'Application')}`,
        overleafUrl: legacyLetter,
        description: '',
      });
    }
    documents = buildDocuments(migratedInputs);
  }

  return {
    ...(raw as unknown as JobRecord),
    documents,
  };
}

function migrateMasterDoc(raw: Record<string, unknown>): MasterDocument {
  return {
    ...(raw as unknown as MasterDocument),
    category: normalizeCategory(typeof raw.category === 'string' ? raw.category : 'others'),
  };
}

function createDefaultSharedData(): SharedDataSnapshot {
  return {
    version: CURRENT_VERSION,
    updatedAt: Date.now(),
    jobs: INITIAL_JOBS,
    masterDocuments: INITIAL_MASTER_DOCUMENTS,
  };
}

function loadSharedData(): SharedDataSnapshot {
  try {
    const rawV2 = window.localStorage.getItem(STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<SharedDataSnapshot>;
      if (Array.isArray(parsed.jobs) && Array.isArray(parsed.masterDocuments)) {
        return {
          version: CURRENT_VERSION,
          updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
          jobs: parsed.jobs.map((j) => migrateJob(j as unknown as Record<string, unknown>)),
          masterDocuments: parsed.masterDocuments.map((d) =>
            migrateMasterDoc(d as unknown as Record<string, unknown>),
          ),
        };
      }
    }

    const rawV1 = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV1) {
      const parsed = JSON.parse(rawV1) as { jobs?: unknown[]; masterDocuments?: unknown[] };
      if (Array.isArray(parsed.jobs) && Array.isArray(parsed.masterDocuments)) {
        return {
          version: CURRENT_VERSION,
          updatedAt: Date.now(),
          jobs: parsed.jobs.map((j) => migrateJob(j as Record<string, unknown>)),
          masterDocuments: parsed.masterDocuments.map((d) =>
            migrateMasterDoc(d as Record<string, unknown>),
          ),
        };
      }
    }
  } catch {
    // Fallback to clean seeded data if storage is unavailable/corrupt
  }
  return createDefaultSharedData();
}

function loadSessionRole(): UserRole {
  try {
    const raw = window.sessionStorage.getItem(SESSION_ROLE_KEY);
    if (raw === 'user' || raw === 'agent') return raw;
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function persistSessionRole(role: UserRole): void {
  try {
    if (role === null) {
      window.sessionStorage.removeItem(SESSION_ROLE_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_ROLE_KEY, role);
    }
  } catch {
    // Ignore storage write errors
  }
}

function persistSharedData(snapshot: SharedDataSnapshot): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors in restricted preview browsers
  }
}

export interface AppStoreContextValue {
  role: UserRole;
  jobs: JobRecord[];
  masterDocuments: MasterDocument[];
  loginAsUser: (username: string, password: string) => boolean;
  loginAsAgent: () => void;
  logout: () => void;
  createJob: (input: CreateOrUpdateJobInput) => JobRecord;
  updateJob: (id: string, input: CreateOrUpdateJobInput) => void;
  deleteJob: (id: string) => void;
  rejectJob: (id: string) => JobRecord | null;
  updateHumanInputs: (id: string, humanInputs: string) => void;
  updateJobDocuments: (id: string, documents: JobDocumentInput[]) => void;
  approveJob: (id: string, humanInputs?: string) => JobRecord | null;
  setQueueStatus: (id: string, status: QueueStatus) => void;
  pushJobUpdate: (id: string, input: PushUpdateInput) => JobRecord | null;
  simulateRandomUpdate: () => JobRecord | null;
  markUpdateRead: (id: string) => void;
  markAllUpdatesRead: () => void;
  addMasterDoc: (doc: Omit<MasterDocument, 'id' | 'updatedAt'>) => MasterDocument;
  updateMasterDoc: (id: string, doc: Omit<MasterDocument, 'id' | 'updatedAt'>) => void;
  deleteMasterDoc: (id: string) => void;
  resetDemoData: () => void;
}

const AppStoreContext = createContext<AppStoreContextValue | null>(null);

export function AppStoreProvider({ children }: { children: ReactNode }) {
  // Keep login role per-tab (sessionStorage) so User & Agent tabs can run side-by-side in real time
  const [role, setRole] = useState<UserRole>(() => loadSessionRole());
  const [data, setData] = useState<SharedDataSnapshot>(() => loadSharedData());

  const dataRef = useRef<SharedDataSnapshot>(data);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const simCursorRef = useRef(0);

  dataRef.current = data;

  const commitData = useCallback((updater: (prev: SharedDataSnapshot) => SharedDataSnapshot) => {
    const prev = dataRef.current;
    const nextRaw = updater(prev);
    const next: SharedDataSnapshot = {
      ...nextRaw,
      version: CURRENT_VERSION,
      updatedAt: Math.max(Date.now(), prev.updatedAt + 1),
    };
    dataRef.current = next;
    setData(next);
    persistSharedData(next);
    try {
      channelRef.current?.postMessage(next);
    } catch {
      // BroadcastChannel may be unavailable in older/restricted contexts
    }
  }, []);

  // Write initial snapshot once if storage is empty so newly opened tabs see the same baseline
  useEffect(() => {
    try {
      if (!window.localStorage.getItem(STORAGE_KEY)) {
        persistSharedData(dataRef.current);
      }
    } catch {
      // Ignore
    }
  }, []);

  // Subscribe to real-time updates across tabs/windows via BroadcastChannel + localStorage events
  useEffect(() => {
    const applyIncoming = (incoming: SharedDataSnapshot | null | undefined) => {
      if (!incoming || !Array.isArray(incoming.jobs) || !Array.isArray(incoming.masterDocuments)) {
        return;
      }
      if (incoming.updatedAt <= dataRef.current.updatedAt) {
        return;
      }
      const normalized: SharedDataSnapshot = {
        version: CURRENT_VERSION,
        updatedAt: incoming.updatedAt,
        jobs: incoming.jobs.map((j) => migrateJob(j as unknown as Record<string, unknown>)),
        masterDocuments: incoming.masterDocuments.map((d) =>
          migrateMasterDoc(d as unknown as Record<string, unknown>),
        ),
      };
      dataRef.current = normalized;
      setData(normalized);
    };

    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channelRef.current = channel;
      channel.onmessage = (event: MessageEvent<SharedDataSnapshot>) => {
        applyIncoming(event.data);
      };
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      try {
        applyIncoming(JSON.parse(event.newValue) as SharedDataSnapshot);
      } catch {
        // Ignore malformed payloads
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      if (channelRef.current) {
        channelRef.current.close();
        channelRef.current = null;
      }
    };
  }, []);

  const loginAsUser = useCallback((username: string, password: string): boolean => {
    const valid = username.trim() === 'user' && password === 'user';
    if (!valid) return false;
    persistSessionRole('user');
    setRole('user');
    return true;
  }, []);

  const loginAsAgent = useCallback(() => {
    persistSessionRole('agent');
    setRole('agent');
  }, []);

  const logout = useCallback(() => {
    persistSessionRole(null);
    setRole(null);
  }, []);

  const createJob = useCallback(
    (input: CreateOrUpdateJobInput): JobRecord => {
      const now = new Date().toISOString();
      const prevJobs = dataRef.current.jobs;
      const maxSerial = prevJobs.reduce((max, j) => Math.max(max, j.serialNumber), 0);
      const created: JobRecord = {
        id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        serialNumber: maxSerial + 1,
        title: input.title.trim(),
        company: input.company?.trim() || 'Independent Opportunity',
        location: input.location?.trim() || 'Remote',
        workMode: input.workMode?.trim() || 'Flexible',
        postedDate: now.slice(0, 10),
        description: input.description.trim(),
        aiModifications: input.aiModifications.trim(),
        humanInputs: '',
        documents: buildDocuments(input.documents),
        stage: 'filtered',
        queueStatus: 'pending',
        createdAt: now,
        approvedAt: null,
        processedAt: null,
        createdByAgent: true,
        update: {
          status: 'waiting',
          headline: 'Waiting for application update',
          summary: 'Added by agent. Awaiting user review and approval.',
          updatedAt: null,
          read: true,
        },
      };
      commitData((prev) => ({
        ...prev,
        jobs: [created, ...prev.jobs],
      }));
      return created;
    },
    [commitData],
  );

  const updateJob = useCallback(
    (id: string, input: CreateOrUpdateJobInput) => {
      const docs = buildDocuments(input.documents);
      commitData((prev) => ({
        ...prev,
        jobs: prev.jobs.map((job) =>
          job.id === id
            ? {
                ...job,
                title: input.title.trim(),
                company: input.company?.trim() || job.company,
                location: input.location?.trim() || job.location,
                workMode: input.workMode?.trim() || job.workMode,
                description: input.description.trim(),
                aiModifications: input.aiModifications.trim(),
                documents: docs,
              }
            : job,
        ),
      }));
    },
    [commitData],
  );

  const deleteJob = useCallback(
    (id: string) => {
      commitData((prev) => ({
        ...prev,
        jobs: prev.jobs.filter((job) => job.id !== id),
      }));
    },
    [commitData],
  );

  const rejectJob = useCallback(
    (id: string): JobRecord | null => {
      const existing = dataRef.current.jobs.find((job) => job.id === id) || null;
      if (!existing) return null;
      commitData((prev) => ({
        ...prev,
        jobs: prev.jobs.filter((job) => job.id !== id),
      }));
      return existing;
    },
    [commitData],
  );

  const updateHumanInputs = useCallback(
    (id: string, humanInputs: string) => {
      commitData((prev) => ({
        ...prev,
        jobs: prev.jobs.map((job) => (job.id === id ? { ...job, humanInputs } : job)),
      }));
    },
    [commitData],
  );

  const updateJobDocuments = useCallback(
    (id: string, documents: JobDocumentInput[]) => {
      const normalizedDocs = buildDocuments(documents);
      commitData((prev) => ({
        ...prev,
        jobs: prev.jobs.map((job) => (job.id === id ? { ...job, documents: normalizedDocs } : job)),
      }));
    },
    [commitData],
  );

  const approveJob = useCallback(
    (id: string, humanInputs?: string): JobRecord | null => {
      const existing = dataRef.current.jobs.find((job) => job.id === id);
      if (!existing) return null;
      const now = new Date().toISOString();
      const updatedJob: JobRecord = {
        ...existing,
        humanInputs: humanInputs !== undefined ? humanInputs : existing.humanInputs,
        stage: 'queued',
        queueStatus: 'pending',
        approvedAt: now,
      };
      commitData((prev) => ({
        ...prev,
        jobs: prev.jobs.map((job) => (job.id === id ? updatedJob : job)),
      }));
      return updatedJob;
    },
    [commitData],
  );

  const setQueueStatus = useCallback(
    (id: string, status: QueueStatus) => {
      const now = new Date().toISOString();
      commitData((prev) => ({
        ...prev,
        jobs: prev.jobs.map((job) => {
          if (job.id !== id) return job;
          return {
            ...job,
            stage: 'queued',
            queueStatus: status,
            processedAt: status === 'done' ? now : job.processedAt,
          };
        }),
      }));
    },
    [commitData],
  );

  const pushJobUpdate = useCallback(
    (id: string, input: PushUpdateInput): JobRecord | null => {
      const existing = dataRef.current.jobs.find((job) => job.id === id);
      if (!existing) return null;
      const now = new Date().toISOString();
      const updatedJob: JobRecord = {
        ...existing,
        update: {
          status: input.status,
          headline: input.headline.trim(),
          summary: input.summary.trim(),
          updatedAt: now,
          read: false,
        },
      };
      commitData((prev) => ({
        ...prev,
        jobs: prev.jobs.map((job) => (job.id === id ? updatedJob : job)),
      }));
      return updatedJob;
    },
    [commitData],
  );

  const simulateRandomUpdate = useCallback((): JobRecord | null => {
    const prevJobs = dataRef.current.jobs;
    if (prevJobs.length === 0) return null;

    const now = new Date().toISOString();
    const payload = SIMULATED_UPDATE_POOL[simCursorRef.current % SIMULATED_UPDATE_POOL.length];
    simCursorRef.current += 1;

    const candidate =
      prevJobs.find((j) => j.stage === 'queued' && j.update.status === 'waiting') ||
      prevJobs.find((j) => j.update.status === 'waiting') ||
      [...prevJobs].sort((a, b) => {
        const ta = a.update.updatedAt ? new Date(a.update.updatedAt).getTime() : 0;
        const tb = b.update.updatedAt ? new Date(b.update.updatedAt).getTime() : 0;
        return ta - tb;
      })[0];

    if (!candidate) return null;

    const updated: JobRecord = {
      ...candidate,
      update: {
        status: payload.status,
        headline: payload.headline,
        summary: `${candidate.company} — ${payload.summary}`,
        updatedAt: now,
        read: false,
      },
    };

    commitData((prev) => ({
      ...prev,
      jobs: prev.jobs.map((j) => (j.id === candidate.id ? updated : j)),
    }));

    return updated;
  }, [commitData]);

  const markUpdateRead = useCallback(
    (id: string) => {
      commitData((prev) => ({
        ...prev,
        jobs: prev.jobs.map((job) =>
          job.id === id ? { ...job, update: { ...job.update, read: true } } : job,
        ),
      }));
    },
    [commitData],
  );

  const markAllUpdatesRead = useCallback(() => {
    commitData((prev) => ({
      ...prev,
      jobs: prev.jobs.map((job) => ({
        ...job,
        update: { ...job.update, read: true },
      })),
    }));
  }, [commitData]);

  const addMasterDoc = useCallback(
    (doc: Omit<MasterDocument, 'id' | 'updatedAt'>): MasterDocument => {
      const now = new Date().toISOString();
      const created: MasterDocument = {
        ...doc,
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        category: normalizeCategory(doc.category),
        title: doc.title.trim(),
        overleafUrl: normalizeUrl(doc.overleafUrl),
        description: doc.description.trim(),
        updatedAt: now,
      };
      commitData((prev) => ({
        ...prev,
        masterDocuments: [created, ...prev.masterDocuments],
      }));
      return created;
    },
    [commitData],
  );

  const updateMasterDoc = useCallback(
    (id: string, doc: Omit<MasterDocument, 'id' | 'updatedAt'>) => {
      const now = new Date().toISOString();
      commitData((prev) => ({
        ...prev,
        masterDocuments: prev.masterDocuments.map((item) =>
          item.id === id
            ? {
                ...item,
                ...doc,
                category: normalizeCategory(doc.category),
                title: doc.title.trim(),
                overleafUrl: normalizeUrl(doc.overleafUrl),
                description: doc.description.trim(),
                updatedAt: now,
              }
            : item,
        ),
      }));
    },
    [commitData],
  );

  const deleteMasterDoc = useCallback(
    (id: string) => {
      commitData((prev) => ({
        ...prev,
        masterDocuments: prev.masterDocuments.filter((item) => item.id !== id),
      }));
    },
    [commitData],
  );

  const resetDemoData = useCallback(() => {
    commitData(() => createDefaultSharedData());
  }, [commitData]);

  const value = useMemo<AppStoreContextValue>(
    () => ({
      role,
      jobs: data.jobs,
      masterDocuments: data.masterDocuments,
      loginAsUser,
      loginAsAgent,
      logout,
      createJob,
      updateJob,
      deleteJob,
      rejectJob,
      updateHumanInputs,
      updateJobDocuments,
      approveJob,
      setQueueStatus,
      pushJobUpdate,
      simulateRandomUpdate,
      markUpdateRead,
      markAllUpdatesRead,
      addMasterDoc,
      updateMasterDoc,
      deleteMasterDoc,
      resetDemoData,
    }),
    [
      role,
      data.jobs,
      data.masterDocuments,
      loginAsUser,
      loginAsAgent,
      logout,
      createJob,
      updateJob,
      deleteJob,
      rejectJob,
      updateHumanInputs,
      updateJobDocuments,
      approveJob,
      setQueueStatus,
      pushJobUpdate,
      simulateRandomUpdate,
      markUpdateRead,
      markAllUpdatesRead,
      addMasterDoc,
      updateMasterDoc,
      deleteMasterDoc,
      resetDemoData,
    ],
  );

  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}

export function useAppStore(): AppStoreContextValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error('useAppStore must be used inside AppStoreProvider');
  }
  return ctx;
}
