import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase/config';
import {
  getQuotaUpgradeUrl,
  handleFirestoreError,
  isQuotaExceededError,
  OperationType,
} from '../firebase/errors';
import {
  LIMITS,
  normalizeCategory,
  normalizeSafeUrl,
  sanitizeJobDocuments,
  sanitizeJobPayload,
  truncate,
} from '../firebase/validators';
import {
  INITIAL_JOBS,
  INITIAL_MASTER_DOCUMENTS,
  SESSION_ROLE_KEY,
  SIMULATED_UPDATE_POOL,
} from './seedData';
import type {
  CreateOrUpdateJobInput,
  JobDocumentInput,
  JobRecord,
  MasterDocument,
  PushUpdateInput,
  QueueStatus,
  UserRole,
} from '../types';

function loadSessionRole(): UserRole {
  try {
    const raw = window.sessionStorage.getItem(SESSION_ROLE_KEY);
    if (raw === 'user' || raw === 'agent') return raw;
  } catch {
    // Ignore sessionStorage restrictions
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
    // Ignore sessionStorage restrictions
  }
}

function timestampToIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

function mapFirestoreJob(id: string, data: Record<string, unknown>): JobRecord {
  const rawUpdate = (data.update && typeof data.update === 'object'
    ? data.update
    : {}) as Record<string, unknown>;
  const rawDocs = Array.isArray(data.documents)
    ? (data.documents as JobDocumentInput[])
    : [];

  return {
    id,
    serialNumber: typeof data.serialNumber === 'number' ? data.serialNumber : 1,
    title: typeof data.title === 'string' ? data.title : 'Untitled Job',
    company: typeof data.company === 'string' ? data.company : '',
    location: typeof data.location === 'string' ? data.location : '',
    workMode: typeof data.workMode === 'string' ? data.workMode : '',
    postedDate: typeof data.postedDate === 'string' ? data.postedDate : '',
    applicationUrl: typeof data.applicationUrl === 'string' ? data.applicationUrl : '',
    description: typeof data.description === 'string' ? data.description : '',
    aiModifications: typeof data.aiModifications === 'string' ? data.aiModifications : '',
    humanInputs: typeof data.humanInputs === 'string' ? data.humanInputs : '',
    documents: sanitizeJobDocuments(rawDocs),
    stage: data.stage === 'queued' ? 'queued' : 'filtered',
    queueStatus:
      data.queueStatus === 'working' || data.queueStatus === 'done'
        ? data.queueStatus
        : 'pending',
    createdAt: timestampToIso(data.createdAt) || new Date().toISOString(),
    approvedAt: timestampToIso(data.approvedAt),
    processedAt: timestampToIso(data.processedAt),
    createdByAgent: Boolean(data.createdByAgent),
    update: {
      status:
        rawUpdate.status === 'update' ||
        rawUpdate.status === 'interview' ||
        rawUpdate.status === 'rejected'
          ? rawUpdate.status
          : 'waiting',
      headline:
        typeof rawUpdate.headline === 'string'
          ? rawUpdate.headline
          : 'Waiting for application update',
      summary: typeof rawUpdate.summary === 'string' ? rawUpdate.summary : '',
      updatedAt: timestampToIso(rawUpdate.updatedAt),
      read: typeof rawUpdate.read === 'boolean' ? rawUpdate.read : true,
    },
  };
}

function mapFirestoreMasterDoc(id: string, data: Record<string, unknown>): MasterDocument {
  return {
    id,
    title: typeof data.title === 'string' ? data.title : 'Untitled Template',
    category: normalizeCategory(typeof data.category === 'string' ? data.category : 'others'),
    overleafUrl: typeof data.overleafUrl === 'string' ? data.overleafUrl : '',
    description: typeof data.description === 'string' ? data.description : '',
    updatedAt: timestampToIso(data.updatedAt) || new Date().toISOString(),
  };
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export interface AppStoreContextValue {
  authReady: boolean;
  user: User | null;
  authError: string | null;
  cloudError: string | null;
  dataLoading: boolean;
  sampleSeeded: boolean;
  agentConnected: boolean;
  agentLabel: string;
  agentLastSeenAt: string | null;
  role: UserRole;
  jobs: JobRecord[];
  masterDocuments: MasterDocument[];
  signInWithGoogle: () => Promise<boolean>;
  signOutAccount: () => Promise<void>;
  enterUserPortal: () => void;
  enterAgentPortal: () => void;
  exitPortal: () => Promise<void>;
  createJob: (input: CreateOrUpdateJobInput) => Promise<boolean>;
  updateJob: (id: string, input: CreateOrUpdateJobInput) => Promise<boolean>;
  deleteJob: (id: string) => Promise<boolean>;
  rejectJob: (id: string) => Promise<boolean>;
  updateHumanInputs: (id: string, humanInputs: string) => Promise<boolean>;
  updateJobDocuments: (id: string, documents: JobDocumentInput[]) => Promise<boolean>;
  approveJob: (id: string, humanInputs?: string) => Promise<boolean>;
  setQueueStatus: (id: string, status: QueueStatus) => Promise<boolean>;
  pushJobUpdate: (id: string, input: PushUpdateInput) => Promise<boolean>;
  simulateRandomUpdate: () => Promise<JobRecord | null>;
  markUpdateRead: (id: string) => Promise<void>;
  markAllUpdatesRead: () => Promise<void>;
  addMasterDoc: (doc: Omit<MasterDocument, 'id' | 'updatedAt'>) => Promise<boolean>;
  updateMasterDoc: (id: string, doc: Omit<MasterDocument, 'id' | 'updatedAt'>) => Promise<boolean>;
  deleteMasterDoc: (id: string) => Promise<boolean>;
  loadSampleData: () => Promise<boolean>;
}

const AppStoreContext = createContext<AppStoreContextValue | null>(null);

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [sampleSeeded, setSampleSeeded] = useState(false);
  const [agentConnected, setAgentConnected] = useState(false);
  const [agentLabel, setAgentLabel] = useState('Computer Browser Agent');
  const [agentLastSeenAt, setAgentLastSeenAt] = useState<string | null>(null);
  const [jobsLoaded, setJobsLoaded] = useState(false);
  const [docsLoaded, setDocsLoaded] = useState(false);
  const [role, setRole] = useState<UserRole>(() => loadSessionRole());
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [masterDocuments, setMasterDocuments] = useState<MasterDocument[]>([]);

  const jobsRef = useRef<JobRecord[]>([]);
  const nextSerialRef = useRef<number>(1);
  const simCursorRef = useRef(0);
  const pendingAgentLinkRef = useRef(false);

  jobsRef.current = jobs;

  const surfaceWriteError = useCallback(
    (error: unknown, operation: OperationType, path: string): false => {
      if (isQuotaExceededError(error)) {
        const msg = `Daily Firestore free-tier quota exceeded. Quotas reset at midnight Pacific. Manage database: ${getQuotaUpgradeUrl()}`;
        setCloudError(msg);
        return false;
      }
      setCloudError(
        error instanceof Error ? error.message : 'Unable to sync change to Firestore.',
      );
      handleFirestoreError(error, operation, path);
    },
    [],
  );

  // 1. Auth readiness gate (onAuthStateChanged)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setWorkspaceReady(false);
        setJobsLoaded(false);
        setDocsLoaded(false);
        setJobs([]);
        setMasterDocuments([]);
        setSampleSeeded(false);
        setAgentConnected(false);
        setAgentLabel('Computer Browser Agent');
        setAgentLastSeenAt(null);
        pendingAgentLinkRef.current = false;
        nextSerialRef.current = 1;
        persistSessionRole(null);
        setRole(null);
      }
    });
    return unsubscribe;
  }, []);

  // 2. Ensure /users/{uid} workspace profile exists once authenticated
  const uid = user?.uid ?? null;
  const emailVerified = Boolean(user?.emailVerified);
  const userDisplayName = user?.displayName ?? '';

  useEffect(() => {
    if (!authReady || !user || !uid || !emailVerified) return;

    let cancelled = false;
    const currentUser = user;
    const workspacePath = `users/${uid}`;
    const workspaceRef = doc(db, 'users', uid);

    async function ensureWorkspace() {
      // Ensure Firebase Auth has attached a fresh ID token before the first Firestore call
      try {
        await currentUser.getIdToken();
      } catch (tokenError) {
        if (!cancelled) {
          setCloudError(
            tokenError instanceof Error
              ? tokenError.message
              : 'Unable to refresh authentication token.',
          );
        }
        return;
      }

      let snap;
      try {
        snap = await getDoc(workspaceRef);
      } catch (error) {
        if (!cancelled) {
          try {
            surfaceWriteError(error, OperationType.GET, workspacePath);
          } catch {
            // Structured error already logged and surfaced via cloudError banner
          }
        }
        return;
      }

      if (cancelled) return;

      try {
        if (!snap.exists()) {
          const linkingAgentNow = pendingAgentLinkRef.current || loadSessionRole() === 'agent';
          await setDoc(workspaceRef, {
            ownerId: uid,
            displayName: truncate(userDisplayName || 'My Workspace', LIMITS.maxDisplayName),
            nextSerialNumber: 1,
            sampleSeeded: false,
            agentConnected: linkingAgentNow,
            agentLabel: 'Computer Browser Agent',
            agentLastSeenAt: linkingAgentNow ? serverTimestamp() : null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          pendingAgentLinkRef.current = false;
          if (!cancelled) {
            nextSerialRef.current = 1;
            setSampleSeeded(false);
            setAgentConnected(linkingAgentNow);
          }
        } else {
          const data = snap.data();
          if (typeof data.nextSerialNumber === 'number') {
            nextSerialRef.current = data.nextSerialNumber;
          }
          setSampleSeeded(Boolean(data.sampleSeeded));
          setAgentConnected(Boolean(data.agentConnected));
          setAgentLabel(
            typeof data.agentLabel === 'string' && data.agentLabel.trim()
              ? data.agentLabel
              : 'Computer Browser Agent',
          );
          setAgentLastSeenAt(timestampToIso(data.agentLastSeenAt));

          if (pendingAgentLinkRef.current || loadSessionRole() === 'agent') {
            pendingAgentLinkRef.current = false;
            await updateDoc(workspaceRef, {
              agentConnected: true,
              agentLabel: 'Computer Browser Agent',
              agentLastSeenAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        if (!cancelled) {
          setWorkspaceReady(true);
          setCloudError(null);
        }
      } catch (error) {
        if (!cancelled) {
          try {
            surfaceWriteError(error, OperationType.CREATE, workspacePath);
          } catch {
            // Structured error already logged and surfaced via cloudError banner
          }
        }
      }
    }

    void ensureWorkspace();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, uid, emailVerified, userDisplayName, surfaceWriteError]);

  // 3. Live Firestore onSnapshot subscriptions (bounded, owner-scoped, gated on authReady + workspaceReady)
  useEffect(() => {
    if (!authReady || !uid || !emailVerified || !workspaceReady) return;

    const jobsPath = `users/${uid}/jobs`;
    const jobsQuery = query(
      collection(db, 'users', uid, 'jobs'),
      where('ownerId', '==', uid),
      limit(100),
    );

    const unsubJobs = onSnapshot(
      jobsQuery,
      (snapshot) => {
        const nextJobs = snapshot.docs.map((d) =>
          mapFirestoreJob(d.id, d.data() as Record<string, unknown>),
        );
        const maxSerial = nextJobs.reduce((max, j) => Math.max(max, j.serialNumber), 0);
        if (maxSerial + 1 > nextSerialRef.current) {
          nextSerialRef.current = maxSerial + 1;
        }
        setJobs(nextJobs);
        setJobsLoaded(true);
        setCloudError(null);
      },
      (error) => {
        setJobsLoaded(true);
        surfaceWriteError(error, OperationType.LIST, jobsPath);
      },
    );

    const docsPath = `users/${uid}/masterDocuments`;
    const docsQuery = query(
      collection(db, 'users', uid, 'masterDocuments'),
      where('ownerId', '==', uid),
      limit(100),
    );

    const unsubDocs = onSnapshot(
      docsQuery,
      (snapshot) => {
        const nextDocs = snapshot.docs
          .map((d) => mapFirestoreMasterDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        setMasterDocuments(nextDocs);
        setDocsLoaded(true);
        setCloudError(null);
      },
      (error) => {
        setDocsLoaded(true);
        surfaceWriteError(error, OperationType.LIST, docsPath);
      },
    );

    const workspaceDocRef = doc(db, 'users', uid);
    const unsubWorkspace = onSnapshot(
      workspaceDocRef,
      (snapshot) => {
        if (!snapshot.exists()) return;
        const data = snapshot.data();
        if (typeof data.nextSerialNumber === 'number' && data.nextSerialNumber > nextSerialRef.current) {
          nextSerialRef.current = data.nextSerialNumber;
        }
        setSampleSeeded(Boolean(data.sampleSeeded));
        setAgentConnected(Boolean(data.agentConnected));
        setAgentLabel(
          typeof data.agentLabel === 'string' && data.agentLabel.trim()
            ? data.agentLabel
            : 'Computer Browser Agent',
        );
        setAgentLastSeenAt(timestampToIso(data.agentLastSeenAt));
      },
      (error) => {
        surfaceWriteError(error, OperationType.GET, `users/${uid}`);
      },
    );

    return () => {
      unsubJobs();
      unsubDocs();
      unsubWorkspace();
    };
  }, [authReady, uid, emailVerified, workspaceReady, surfaceWriteError]);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Google sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
      return false;
    }
  }, []);

  const signOutAccount = useCallback(async () => {
    const activeUid = auth.currentUser?.uid ?? null;
    if (role === 'agent' && activeUid) {
      try {
        await updateDoc(doc(db, 'users', activeUid), {
          agentConnected: false,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Proceed with sign-out even if status update fails
      }
    }
    pendingAgentLinkRef.current = false;
    persistSessionRole(null);
    setRole(null);
    await signOut(auth);
  }, [role]);

  const enterUserPortal = useCallback(() => {
    persistSessionRole('user');
    setRole('user');
  }, []);

  const enterAgentPortal = useCallback(() => {
    const activeUid = auth.currentUser?.uid ?? uid;
    if (!activeUid) return;
    pendingAgentLinkRef.current = true;
    persistSessionRole('agent');
    setRole('agent');
    if (workspaceReady && activeUid === uid) {
      pendingAgentLinkRef.current = false;
      void updateDoc(doc(db, 'users', activeUid), {
        agentConnected: true,
        agentLabel: 'Computer Browser Agent',
        agentLastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((error) => {
        try {
          surfaceWriteError(error, OperationType.UPDATE, `users/${activeUid}`);
        } catch {
          // Logged and surfaced via cloudError banner
        }
      });
    }
  }, [uid, workspaceReady, surfaceWriteError]);

  const exitPortal = useCallback(async () => {
    const activeUid = auth.currentUser?.uid ?? null;
    if (role === 'agent' && activeUid) {
      try {
        await updateDoc(doc(db, 'users', activeUid), {
          agentConnected: false,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Proceed with exiting portal even if status update fails
      }
    }
    pendingAgentLinkRef.current = false;
    persistSessionRole(null);
    setRole(null);
  }, [role]);

  const createJob = useCallback(
    async (input: CreateOrUpdateJobInput): Promise<boolean> => {
      if (!uid) return false;
      const sanitized = sanitizeJobPayload(input);
      if (!sanitized.title) return false;

      const jobId = makeSafeId('job');
      const nextSerial = Math.max(
        nextSerialRef.current,
        jobsRef.current.reduce((max, j) => Math.max(max, j.serialNumber), 0) + 1,
      );
      nextSerialRef.current = nextSerial + 1;

      const path = `users/${uid}/jobs/${jobId}`;
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'users', uid, 'jobs', jobId), {
          ownerId: uid,
          serialNumber: Math.min(nextSerial, LIMITS.maxSerialNumber),
          title: sanitized.title,
          company: sanitized.company,
          location: sanitized.location,
          workMode: sanitized.workMode,
          postedDate: sanitized.postedDate,
          applicationUrl: sanitized.applicationUrl,
          description: sanitized.description,
          aiModifications: sanitized.aiModifications,
          humanInputs: '',
          documents: sanitized.documents,
          stage: 'filtered',
          queueStatus: 'pending',
          createdByAgent: true,
          approvedAt: null,
          processedAt: null,
          update: {
            status: 'waiting',
            headline: 'Waiting for application update',
            summary: 'Added by agent. Awaiting user review and approval.',
            updatedAt: null,
            read: true,
          },
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', uid), {
          nextSerialNumber: Math.min(nextSerial + 1, LIMITS.maxSerialNumber),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.CREATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const updateJob = useCallback(
    async (id: string, input: CreateOrUpdateJobInput): Promise<boolean> => {
      if (!uid) return false;
      const sanitized = sanitizeJobPayload(input);
      if (!sanitized.title) return false;
      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          title: sanitized.title,
          company: sanitized.company,
          location: sanitized.location,
          workMode: sanitized.workMode,
          postedDate: sanitized.postedDate,
          applicationUrl: sanitized.applicationUrl,
          description: sanitized.description,
          aiModifications: sanitized.aiModifications,
          documents: sanitized.documents,
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const deleteJob = useCallback(
    async (id: string): Promise<boolean> => {
      if (!uid) return false;
      const path = `users/${uid}/jobs/${id}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'jobs', id));
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.DELETE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const rejectJob = useCallback(
    async (id: string): Promise<boolean> => deleteJob(id),
    [deleteJob],
  );

  const updateHumanInputs = useCallback(
    async (id: string, humanInputs: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      const safeInputs = truncate(humanInputs, LIMITS.maxHumanInputs);
      // Skip no-op writes to preserve daily write quota
      if (existing && existing.humanInputs === safeInputs) return true;
      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          humanInputs: safeInputs,
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const updateJobDocuments = useCallback(
    async (id: string, documents: JobDocumentInput[]): Promise<boolean> => {
      if (!uid) return false;
      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          documents: sanitizeJobDocuments(documents),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const approveJob = useCallback(
    async (id: string, humanInputs?: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (!existing) return false;
      const safeInputs = truncate(
        humanInputs !== undefined ? humanInputs : existing.humanInputs,
        LIMITS.maxHumanInputs,
      );
      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          humanInputs: safeInputs,
          stage: 'queued',
          queueStatus: 'pending',
          approvedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const setQueueStatus = useCallback(
    async (id: string, status: QueueStatus): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (!existing || existing.queueStatus === status) return true;
      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          queueStatus: status,
          processedAt: status === 'done' ? serverTimestamp() : existing.processedAt ? Timestamp.fromDate(new Date(existing.processedAt)) : null,
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const pushJobUpdate = useCallback(
    async (id: string, input: PushUpdateInput): Promise<boolean> => {
      if (!uid) return false;
      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          update: {
            status: input.status,
            headline: truncate(input.headline, LIMITS.maxUpdateHeadline),
            summary: truncate(input.summary, LIMITS.maxUpdateSummary),
            updatedAt: serverTimestamp(),
            read: false,
          },
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const simulateRandomUpdate = useCallback(async (): Promise<JobRecord | null> => {
    if (!uid) return null;
    const prevJobs = jobsRef.current;
    if (prevJobs.length === 0) return null;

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

    const ok = await pushJobUpdate(candidate.id, {
      status: payload.status,
      headline: payload.headline,
      summary: `${candidate.company} — ${payload.summary}`,
    });

    return ok ? candidate : null;
  }, [uid, pushJobUpdate]);

  const markUpdateRead = useCallback(
    async (id: string): Promise<void> => {
      if (!uid) return;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (!existing || existing.update.read) return;
      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          'update.read': true,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const markAllUpdatesRead = useCallback(async (): Promise<void> => {
    if (!uid) return;
    const unread = jobsRef.current.filter(
      (j) => j.update.status !== 'waiting' && !j.update.read,
    );
    if (unread.length === 0) return;
    try {
      const batch = writeBatch(db);
      for (const job of unread) {
        batch.update(doc(db, 'users', uid, 'jobs', job.id), {
          'update.read': true,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (error) {
      surfaceWriteError(error, OperationType.UPDATE, `users/${uid}/jobs`);
    }
  }, [uid, surfaceWriteError]);

  const addMasterDoc = useCallback(
    async (input: Omit<MasterDocument, 'id' | 'updatedAt'>): Promise<boolean> => {
      if (!uid) return false;
      const safeUrl = normalizeSafeUrl(input.overleafUrl);
      if (!safeUrl || !input.title.trim()) return false;
      const docId = makeSafeId('doc');
      const path = `users/${uid}/masterDocuments/${docId}`;
      try {
        await setDoc(doc(db, 'users', uid, 'masterDocuments', docId), {
          ownerId: uid,
          title: truncate(input.title, LIMITS.maxTitle),
          category: normalizeCategory(input.category),
          overleafUrl: safeUrl,
          description: truncate(input.description, LIMITS.maxDocDescription),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.CREATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const updateMasterDoc = useCallback(
    async (id: string, input: Omit<MasterDocument, 'id' | 'updatedAt'>): Promise<boolean> => {
      if (!uid) return false;
      const safeUrl = normalizeSafeUrl(input.overleafUrl);
      if (!safeUrl || !input.title.trim()) return false;
      const path = `users/${uid}/masterDocuments/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'masterDocuments', id), {
          title: truncate(input.title, LIMITS.maxTitle),
          category: normalizeCategory(input.category),
          overleafUrl: safeUrl,
          description: truncate(input.description, LIMITS.maxDocDescription),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const deleteMasterDoc = useCallback(
    async (id: string): Promise<boolean> => {
      if (!uid) return false;
      const path = `users/${uid}/masterDocuments/${id}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'masterDocuments', id));
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.DELETE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  // Explicit one-time sample loader (never runs automatically on empty snapshots; <= 10 docs total)
  const loadSampleData = useCallback(async (): Promise<boolean> => {
    if (!uid) return false;
    try {
      const batch = writeBatch(db);
      for (const job of INITIAL_JOBS) {
        batch.set(doc(db, 'users', uid, 'jobs', job.id), {
          ownerId: uid,
          serialNumber: job.serialNumber,
          title: truncate(job.title, LIMITS.maxTitle),
          company: truncate(job.company, LIMITS.maxCompany),
          location: truncate(job.location, LIMITS.maxLocation),
          workMode: truncate(job.workMode, LIMITS.maxWorkMode),
          postedDate: truncate(job.postedDate, LIMITS.maxPostedDate),
          applicationUrl: normalizeSafeUrl(job.applicationUrl),
          description: truncate(job.description, LIMITS.maxDescription),
          aiModifications: truncate(job.aiModifications, LIMITS.maxAiModifications),
          humanInputs: truncate(job.humanInputs, LIMITS.maxHumanInputs),
          documents: sanitizeJobDocuments(job.documents),
          stage: job.stage,
          queueStatus: job.queueStatus,
          createdByAgent: job.createdByAgent,
          approvedAt: job.approvedAt ? Timestamp.fromDate(new Date(job.approvedAt)) : null,
          processedAt: job.processedAt ? Timestamp.fromDate(new Date(job.processedAt)) : null,
          update: {
            status: job.update.status,
            headline: truncate(job.update.headline, LIMITS.maxUpdateHeadline),
            summary: truncate(job.update.summary, LIMITS.maxUpdateSummary),
            updatedAt: job.update.updatedAt
              ? Timestamp.fromDate(new Date(job.update.updatedAt))
              : null,
            read: job.update.read,
          },
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const tpl of INITIAL_MASTER_DOCUMENTS) {
        batch.set(doc(db, 'users', uid, 'masterDocuments', tpl.id), {
          ownerId: uid,
          title: truncate(tpl.title, LIMITS.maxTitle),
          category: normalizeCategory(tpl.category),
          overleafUrl: normalizeSafeUrl(tpl.overleafUrl),
          description: truncate(tpl.description, LIMITS.maxDocDescription),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.update(doc(db, 'users', uid), {
        sampleSeeded: true,
        nextSerialNumber: INITIAL_JOBS.length + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      nextSerialRef.current = INITIAL_JOBS.length + 1;
      setSampleSeeded(true);
      return true;
    } catch (error) {
      return surfaceWriteError(error, OperationType.WRITE, `users/${uid}`);
    }
  }, [uid, surfaceWriteError]);

  const dataLoading = Boolean(user && emailVerified && (!workspaceReady || !jobsLoaded || !docsLoaded));

  const value = useMemo<AppStoreContextValue>(
    () => ({
      authReady,
      user,
      authError,
      cloudError,
      dataLoading,
      sampleSeeded,
      agentConnected,
      agentLabel,
      agentLastSeenAt,
      role,
      jobs,
      masterDocuments,
      signInWithGoogle,
      signOutAccount,
      enterUserPortal,
      enterAgentPortal,
      exitPortal,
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
      loadSampleData,
    }),
    [
      authReady,
      user,
      authError,
      cloudError,
      dataLoading,
      sampleSeeded,
      agentConnected,
      agentLabel,
      agentLastSeenAt,
      role,
      jobs,
      masterDocuments,
      signInWithGoogle,
      signOutAccount,
      enterUserPortal,
      enterAgentPortal,
      exitPortal,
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
      loadSampleData,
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
