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
  arrayUnion,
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
  CreateIssueInput,
  CreateOrUpdateJobInput,
  IssueMessage,
  IssueMessageKind,
  IssueRaiser,
  IssueRecord,
  IssueSender,
  IssueStatus,
  JobDocumentInput,
  JobIssueData,
  JobIssueMessage,
  JobIssueState,
  JobRecord,
  JobStatus,
  MasterDocument,
  PushUpdateInput,
  QueueStatus,
  UserPreferencesRecord,
  UserRole,
} from '../types';
import {
  ALL_PREFERENCE_FIELDS,
  createEmptyPreferenceValues,
  type PreferenceValues,
} from '../data/preferenceSchema';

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

function isoToTimestamp(iso: string | null | undefined): Timestamp | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return Timestamp.fromDate(new Date(ms));
}

const VALID_JOB_STATUSES = new Set<JobStatus>([
  'FILTERED',
  'QUEUED',
  'PROCESSING',
  'CHANGES_REQUESTED',
  'ISSUE',
  'PENDING',
  'WORKING',
  'RESOLVED',
  'COMPLETED',
  'REJECTED',
  'ABORTED',
]);

const VALID_ISSUE_STATES = new Set<JobIssueState>([
  'CHANGES_REQUESTED',
  'ISSUE',
  'PENDING',
  'WORKING',
  'RESOLVED',
  'ABORTED',
]);

const VALID_MESSAGE_KINDS = new Set<IssueMessageKind>([
  'feedback',
  'issue_report',
  'changes_reply',
  'question',
  'reply',
  'resolution',
]);

function normalizeJobStatus(data: Record<string, unknown>): JobStatus {
  const raw = typeof data.status === 'string' ? (data.status as JobStatus) : null;
  if (raw && VALID_JOB_STATUSES.has(raw)) {
    // Spec Section 2 & 3: RESOLVED automatically moves to Approved / Queue as QUEUED
    return raw === 'RESOLVED' ? 'QUEUED' : raw;
  }
  if (data.stage === 'queued') {
    if (data.queueStatus === 'done') return 'COMPLETED';
    return data.queueStatus === 'working' ? 'PROCESSING' : 'QUEUED';
  }
  return 'FILTERED';
}

function mapJobIssue(raw: unknown): JobIssueData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const issueType: IssueRaiser = obj.issueType === 'agent' ? 'agent' : 'user';
  const raisedBy: IssueRaiser = obj.raisedBy === 'agent' ? 'agent' : obj.raisedBy === 'user' ? 'user' : issueType;
  const rawState = typeof obj.state === 'string' ? (obj.state as JobIssueState) : 'PENDING';
  const state: JobIssueState = VALID_ISSUE_STATES.has(rawState) ? rawState : 'PENDING';

  const messages: JobIssueMessage[] = Array.isArray(obj.messages)
    ? obj.messages
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => {
          const rawKind = typeof item.kind === 'string' ? (item.kind as IssueMessageKind) : 'reply';
          return {
            id: typeof item.id === 'string' && item.id.trim() ? item.id : `jmsg-${idx}`,
            sender: (item.sender === 'agent' ? 'agent' : 'user') as IssueSender,
            kind: VALID_MESSAGE_KINDS.has(rawKind) ? rawKind : 'reply',
            body: typeof item.body === 'string' ? item.body : '',
            createdAt:
              typeof item.createdAt === 'string' && item.createdAt
                ? item.createdAt
                : new Date().toISOString(),
          };
        })
        .filter((m) => m.body.trim().length > 0)
    : [];

  return {
    issueType,
    raisedBy,
    state,
    messages,
    userRepliedToCurrentIssue:
      typeof obj.userRepliedToCurrentIssue === 'boolean'
        ? obj.userRepliedToCurrentIssue
        : issueType === 'user',
    lastUserReplyAt: timestampToIso(obj.lastUserReplyAt),
    lastAgentMessageAt: timestampToIso(obj.lastAgentMessageAt),
    hasUnreadForUser: Boolean(obj.hasUnreadForUser),
    hasUnreadForAgent: Boolean(obj.hasUnreadForAgent),
    workingAt: timestampToIso(obj.workingAt),
    resolvedAt: timestampToIso(obj.resolvedAt),
    abortedAt: timestampToIso(obj.abortedAt),
  };
}

function serializeJobIssue(
  issue: JobIssueData,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    issueType: issue.issueType,
    raisedBy: issue.raisedBy,
    state: issue.state,
    messages: issue.messages.slice(-LIMITS.maxIssueMessages),
    userRepliedToCurrentIssue: issue.userRepliedToCurrentIssue,
    lastUserReplyAt: isoToTimestamp(issue.lastUserReplyAt),
    lastAgentMessageAt: isoToTimestamp(issue.lastAgentMessageAt),
    hasUnreadForUser: issue.hasUnreadForUser,
    hasUnreadForAgent: issue.hasUnreadForAgent,
    workingAt: isoToTimestamp(issue.workingAt),
    resolvedAt: isoToTimestamp(issue.resolvedAt),
    abortedAt: isoToTimestamp(issue.abortedAt),
    ...overrides,
  };
}

function mapFirestoreJob(id: string, data: Record<string, unknown>): JobRecord {
  const rawUpdate = (data.update && typeof data.update === 'object'
    ? data.update
    : {}) as Record<string, unknown>;
  const rawDocs = Array.isArray(data.documents)
    ? (data.documents as JobDocumentInput[])
    : [];
  const createdAt = timestampToIso(data.createdAt) || new Date().toISOString();
  const status = normalizeJobStatus(data);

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
    status,
    stage: status === 'FILTERED' ? 'filtered' : 'queued',
    queueStatus: status === 'PROCESSING' ? 'working' : status === 'COMPLETED' ? 'done' : 'pending',
    issue: mapJobIssue(data.issue),
    createdAt,
    updatedAt: timestampToIso(data.updatedAt) || createdAt,
    approvedAt: timestampToIso(data.approvedAt),
    processedAt: timestampToIso(data.processedAt),
    completedAt: timestampToIso(data.completedAt),
    rejectedAt: timestampToIso(data.rejectedAt),
    abortedAt: timestampToIso(data.abortedAt),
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

function normalizeIssueStatus(raw: unknown): IssueStatus {
  if (raw === 'resolved') return 'resolved';
  if (raw === 'marked_for_review') return 'marked_for_review';
  if (raw === 'working' || raw === 'replied') return 'working';
  return 'waiting_for_user';
}

function mapFirestoreIssue(id: string, data: Record<string, unknown>): IssueRecord {
  const rawStatus = data.status;
  const status = normalizeIssueStatus(rawStatus);
  const createdBy: IssueSender = data.createdBy === 'user' ? 'user' : 'agent';
  const source = data.source === 'job_feedback' ? 'job_feedback' : 'manual';
  const createdAt = timestampToIso(data.createdAt) || new Date().toISOString();
  const updatedAt = timestampToIso(data.updatedAt) || createdAt;
  const repliedAt = timestampToIso(data.repliedAt);
  const lastUserReplyAt = timestampToIso(data.lastUserReplyAt) ?? repliedAt;
  const lastAgentMessageAt = timestampToIso(data.lastAgentMessageAt) ?? (createdBy === 'agent' ? createdAt : null);
  const initialMessage = typeof data.message === 'string' ? data.message : '';
  const userReply = typeof data.userReply === 'string' ? data.userReply : '';

  const parsedMessages: IssueMessage[] = Array.isArray(data.messages)
    ? data.messages
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => ({
          id:
            typeof item.id === 'string' && item.id.trim()
              ? item.id
              : `msg-legacy-${idx}`,
          sender: (item.sender === 'user' ? 'user' : 'agent') as IssueSender,
          body: typeof item.body === 'string' ? item.body : '',
          createdAt: typeof item.createdAt === 'string' && item.createdAt ? item.createdAt : createdAt,
        }))
        .filter((m) => m.body.trim().length > 0)
    : [];

  let messages = parsedMessages;
  if (messages.length === 0) {
    const synthesized: IssueMessage[] = [];
    if (initialMessage.trim()) {
      synthesized.push({
        id: `legacy-init-${id}`,
        sender: createdBy,
        body: initialMessage,
        createdAt,
      });
    }
    if (userReply.trim() && !(createdBy === 'user' && userReply.trim() === initialMessage.trim())) {
      synthesized.push({
        id: `legacy-user-${id}`,
        sender: 'user',
        body: userReply,
        createdAt: repliedAt || updatedAt,
      });
    }
    messages = synthesized;
  }

  const hasUnreadForAgent =
    typeof data.hasUnreadForAgent === 'boolean'
      ? data.hasUnreadForAgent
      : rawStatus === 'replied';

  const hasUnreadForUser =
    typeof data.hasUnreadForUser === 'boolean'
      ? data.hasUnreadForUser
      : createdBy === 'agent' && (rawStatus === 'open' || rawStatus === 'waiting_for_user' || rawStatus === 'marked_for_review');

  return {
    id,
    serialNumber: typeof data.serialNumber === 'number' ? data.serialNumber : 1,
    jobId: typeof data.jobId === 'string' ? data.jobId : '',
    jobSerialNumber: typeof data.jobSerialNumber === 'number' ? data.jobSerialNumber : 1,
    jobTitle: typeof data.jobTitle === 'string' ? data.jobTitle : 'Untitled Job',
    company: typeof data.company === 'string' ? data.company : '',
    message: initialMessage,
    userReply,
    messages,
    status,
    createdBy,
    source,
    repliedAt,
    lastUserReplyAt,
    lastAgentMessageAt,
    hasUnreadForAgent,
    hasUnreadForUser,
    workingAt: timestampToIso(data.workingAt),
    reviewedAt: timestampToIso(data.reviewedAt),
    resolvedAt: timestampToIso(data.resolvedAt),
    createdAt,
    updatedAt,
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
  issues: IssueRecord[];
  preferences: UserPreferencesRecord;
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
  updateJobDocuments: (
    id: string,
    documents: JobDocumentInput[],
    aiModifications?: string,
  ) => Promise<boolean>;
  approveJob: (id: string, humanInputs?: string) => Promise<boolean>;
  giveJobFeedback: (id: string, comment: string) => Promise<boolean>;
  pickUpQueuedJob: (id: string) => Promise<boolean>;
  completeJob: (id: string) => Promise<boolean>;
  raiseAgentIssue: (id: string, comment: string) => Promise<boolean>;
  pickUpIssue: (id: string) => Promise<boolean>;
  replyUserIssue: (id: string, comment: string) => Promise<boolean>;
  replyAgentIssueChanges: (
    id: string,
    comment: string,
    documents?: JobDocumentInput[],
    aiModifications?: string,
  ) => Promise<boolean>;
  askAgentIssueQuestion: (id: string, question: string) => Promise<boolean>;
  resolveJobIssue: (id: string, actor: 'user' | 'agent') => Promise<boolean>;
  abortJobIssue: (id: string) => Promise<boolean>;
  markJobIssueSeen: (id: string, viewer: 'user' | 'agent') => Promise<void>;
  setQueueStatus: (id: string, status: QueueStatus) => Promise<boolean>;
  pushJobUpdate: (id: string, input: PushUpdateInput) => Promise<boolean>;
  simulateRandomUpdate: () => Promise<JobRecord | null>;
  markUpdateRead: (id: string) => Promise<void>;
  markAllUpdatesRead: () => Promise<void>;
  markJobUpdateInterview: (id: string) => Promise<boolean>;
  markJobUpdateRejected: (id: string) => Promise<boolean>;
  deleteJobUpdate: (id: string) => Promise<boolean>;
  addMasterDoc: (doc: Omit<MasterDocument, 'id' | 'updatedAt'>) => Promise<boolean>;
  updateMasterDoc: (id: string, doc: Omit<MasterDocument, 'id' | 'updatedAt'>) => Promise<boolean>;
  deleteMasterDoc: (id: string) => Promise<boolean>;
  createIssue: (input: CreateIssueInput) => Promise<boolean>;
  submitJobFeedback: (jobId: string, feedback: string) => Promise<string | null>;
  sendIssueMessage: (
    id: string,
    sender: IssueSender,
    body: string,
    nextStatus?: IssueStatus,
  ) => Promise<boolean>;
  markIssueSeen: (id: string, viewer: IssueSender) => Promise<void>;
  setIssueStatus: (id: string, status: IssueStatus, actor?: IssueSender) => Promise<boolean>;
  deleteIssue: (id: string) => Promise<boolean>;
  savePreferences: (values: PreferenceValues) => Promise<boolean>;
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
  const [issuesLoaded, setIssuesLoaded] = useState(false);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [role, setRole] = useState<UserRole>(() => loadSessionRole());
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [masterDocuments, setMasterDocuments] = useState<MasterDocument[]>([]);
  const [issues, setIssues] = useState<IssueRecord[]>([]);
  const [preferences, setPreferences] = useState<UserPreferencesRecord>(() => ({
    values: createEmptyPreferenceValues(),
    updatedAt: null,
  }));

  const jobsRef = useRef<JobRecord[]>([]);
  const rawJobMetaRef = useRef<Map<string, Record<string, unknown>>>(new Map());
  const issuesRef = useRef<IssueRecord[]>([]);
  const legacyIssueIdsRef = useRef<Set<string>>(new Set());
  const preferencesExistsRef = useRef<boolean>(false);
  const nextSerialRef = useRef<number>(1);
  const simCursorRef = useRef(0);
  const pendingAgentLinkRef = useRef(false);

  jobsRef.current = jobs;
  issuesRef.current = issues;

  const surfaceWriteError = useCallback(
    (
      error: unknown,
      operation: OperationType,
      path: string,
      payloadKeys?: string[],
    ): false => {
      if (isQuotaExceededError(error)) {
        const msg = `Daily Firestore free-tier quota exceeded. Quotas reset at midnight Pacific. Manage database: ${getQuotaUpgradeUrl()}`;
        setCloudError(msg);
        return false;
      }
      const match = /\/jobs\/([^/]+)$/.exec(path);
      const jobMeta = match ? rawJobMetaRef.current.get(match[1]) : undefined;
      const diagnostics =
        jobMeta || payloadKeys
          ? {
              ...(jobMeta ? { docMeta: jobMeta } : {}),
              ...(payloadKeys ? { payloadKeys } : {}),
            }
          : undefined;
      setCloudError(
        error instanceof Error ? error.message : 'Unable to sync change to Firestore.',
      );
      handleFirestoreError(error, operation, path, diagnostics);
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
        setIssuesLoaded(false);
        setJobs([]);
        setMasterDocuments([]);
        setIssues([]);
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
        const metaMap = new Map<string, Record<string, unknown>>(rawJobMetaRef.current);
        const nextJobs = snapshot.docs.map((d) => {
          const raw = d.data() as Record<string, unknown>;
          if (!d.metadata.hasPendingWrites) {
            const fieldTypes: Record<string, string> = {};
            for (const [k, v] of Object.entries(raw)) {
              if (v === null) fieldTypes[k] = 'null';
              else if (v instanceof Timestamp) fieldTypes[k] = 'timestamp';
              else if (Array.isArray(v)) fieldTypes[k] = `array(${v.length})`;
              else if (typeof v === 'string') fieldTypes[k] = `string(${v.length})`;
              else fieldTypes[k] = typeof v;
            }
            const rawIssue = raw.issue && typeof raw.issue === 'object' ? (raw.issue as Record<string, unknown>) : null;
            const rawIssueMsgs = rawIssue && Array.isArray(rawIssue.messages) ? rawIssue.messages : null;
            const lastMsg =
              rawIssueMsgs && rawIssueMsgs.length > 0 && rawIssueMsgs[rawIssueMsgs.length - 1] && typeof rawIssueMsgs[rawIssueMsgs.length - 1] === 'object'
                ? (rawIssueMsgs[rawIssueMsgs.length - 1] as Record<string, unknown>)
                : null;
            const rawUpdate = raw.update && typeof raw.update === 'object' ? (raw.update as Record<string, unknown>) : null;
            metaMap.set(d.id, {
              fromCache: d.metadata.fromCache,
              ownerMatchesUid: raw.ownerId === uid,
              status: raw.status ?? null,
              stage: raw.stage ?? null,
              queueStatus: raw.queueStatus ?? null,
              fieldTypes,
              issueKeys: rawIssue ? Object.keys(rawIssue) : null,
              issueMsgCount: rawIssueMsgs ? rawIssueMsgs.length : null,
              issueLastMsgKeys: lastMsg ? Object.keys(lastMsg) : null,
              updateKeys: rawUpdate ? Object.keys(rawUpdate) : null,
            });
          }
          return mapFirestoreJob(d.id, raw);
        });
        rawJobMetaRef.current = metaMap;
        const maxSerial = nextJobs.reduce((max, j) => Math.max(max, j.serialNumber), 0);
        nextSerialRef.current = Math.min(maxSerial + 1, LIMITS.maxSerialNumber);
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

    const issuesPath = `users/${uid}/issues`;
    const issuesQuery = query(
      collection(db, 'users', uid, 'issues'),
      where('ownerId', '==', uid),
      limit(100),
    );

    const unsubIssues = onSnapshot(
      issuesQuery,
      (snapshot) => {
        const legacyIds = new Set<string>();
        const nextIssues = snapshot.docs
          .map((d) => {
            const raw = d.data() as Record<string, unknown>;
            if (!Array.isArray(raw.messages) || raw.messages.length === 0) {
              legacyIds.add(d.id);
            }
            return mapFirestoreIssue(d.id, raw);
          })
          .sort((a, b) => b.serialNumber - a.serialNumber);
        legacyIssueIdsRef.current = legacyIds;
        setIssues(nextIssues);
        setIssuesLoaded(true);
        setCloudError(null);
      },
      (error) => {
        setIssuesLoaded(true);
        surfaceWriteError(error, OperationType.LIST, issuesPath);
      },
    );

    const prefsPath = `users/${uid}/preferences/profile`;
    const prefsDocRef = doc(db, 'users', uid, 'preferences', 'profile');
    const unsubPreferences = onSnapshot(
      prefsDocRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          preferencesExistsRef.current = false;
          setPreferences({ values: createEmptyPreferenceValues(), updatedAt: null });
          setPreferencesLoaded(true);
          return;
        }
        preferencesExistsRef.current = true;
        const raw = snapshot.data() as Record<string, unknown>;
        const values = createEmptyPreferenceValues();
        for (const field of ALL_PREFERENCE_FIELDS) {
          if (field.type === 'static') {
            values[field.key] = field.staticValue ?? '';
            continue;
          }
          const val = raw[field.key];
          if (typeof val === 'string') {
            values[field.key] = val;
          }
        }
        setPreferences({
          values,
          updatedAt: timestampToIso(raw.updatedAt),
        });
        setPreferencesLoaded(true);
      },
      (error) => {
        setPreferencesLoaded(true);
        surfaceWriteError(error, OperationType.GET, prefsPath);
      },
    );

    return () => {
      unsubJobs();
      unsubDocs();
      unsubIssues();
      unsubPreferences();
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
      const maxExistingSerial = jobsRef.current.reduce(
        (max, j) => Math.max(max, j.serialNumber),
        0,
      );
      const nextSerial = Math.min(maxExistingSerial + 1, LIMITS.maxSerialNumber);
      nextSerialRef.current = Math.min(nextSerial + 1, LIMITS.maxSerialNumber);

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
          status: 'FILTERED',
          stage: 'filtered',
          queueStatus: 'pending',
          issue: null,
          createdByAgent: true,
          approvedAt: null,
          processedAt: null,
          completedAt: null,
          rejectedAt: null,
          abortedAt: null,
          update: {
            status: 'waiting',
            headline: 'Waiting for application update',
            summary: 'Added by agent. Awaiting user review.',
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
      const remaining = jobsRef.current
        .filter((j) => j.id !== id)
        .sort((a, b) => {
          if (a.serialNumber !== b.serialNumber) {
            return a.serialNumber - b.serialNumber;
          }
          const timeDiff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
          if (Number.isFinite(timeDiff) && timeDiff !== 0) {
            return timeDiff;
          }
          return a.id.localeCompare(b.id);
        });
      const nextSerial = Math.min(Math.max(1, remaining.length + 1), LIMITS.maxSerialNumber);
      try {
        const batch = writeBatch(db);
        const now = serverTimestamp();
        batch.delete(doc(db, 'users', uid, 'jobs', id));

        const renumberedMap = new Map<string, number>();
        remaining.forEach((job, idx) => {
          const targetSerial = idx + 1;
          if (job.serialNumber !== targetSerial) {
            renumberedMap.set(job.id, targetSerial);
            batch.update(doc(db, 'users', uid, 'jobs', job.id), {
              serialNumber: targetSerial,
              updatedAt: now,
            });
          }
        });

        if (renumberedMap.size > 0) {
          issuesRef.current.forEach((issue) => {
            const nextJobSerial = renumberedMap.get(issue.jobId);
            if (nextJobSerial !== undefined && issue.jobSerialNumber !== nextJobSerial) {
              batch.update(doc(db, 'users', uid, 'issues', issue.id), {
                jobSerialNumber: nextJobSerial,
                updatedAt: now,
              });
            }
          });
        }

        batch.update(doc(db, 'users', uid), {
          nextSerialNumber: nextSerial,
          updatedAt: now,
        });
        await batch.commit();
        nextSerialRef.current = nextSerial;
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.DELETE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const rejectJob = useCallback(
    async (id: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (!existing || existing.status !== 'FILTERED') return false;
      const path = `users/${uid}/jobs/${id}`;
      const patch = {
        status: 'REJECTED',
        stage: 'queued',
        queueStatus: 'pending',
        rejectedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), patch);
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path, Object.keys(patch));
      }
    },
    [uid, surfaceWriteError],
  );

  const updateHumanInputs = useCallback(
    async (id: string, humanInputs: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (!existing || existing.status !== 'FILTERED') return false;
      const safeInputs = truncate(humanInputs, LIMITS.maxHumanInputs);
      if (existing.humanInputs === safeInputs) return true;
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
    async (
      id: string,
      documents: JobDocumentInput[],
      aiModifications?: string,
    ): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (!existing || (existing.status !== 'PROCESSING' && existing.status !== 'WORKING')) {
        return false;
      }
      const path = `users/${uid}/jobs/${id}`;
      const patch: Record<string, unknown> = {
        documents: sanitizeJobDocuments(documents),
        updatedAt: serverTimestamp(),
      };
      if (aiModifications !== undefined) {
        patch.aiModifications = truncate(aiModifications, LIMITS.maxAiModifications);
      }
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), patch);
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
      if (!existing || existing.status !== 'FILTERED') return false;
      const safeInputs = truncate(
        humanInputs !== undefined ? humanInputs : existing.humanInputs,
        LIMITS.maxHumanInputs,
      );
      const path = `users/${uid}/jobs/${id}`;
      const patch = {
        status: 'QUEUED',
        stage: 'queued',
        queueStatus: 'pending',
        humanInputs: safeInputs,
        approvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), patch);
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path, Object.keys(patch));
      }
    },
    [uid, surfaceWriteError],
  );

  const giveJobFeedback = useCallback(
    async (id: string, comment: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      const safeComment = truncate(comment, LIMITS.maxIssueMessage);
      if (!existing || existing.status !== 'FILTERED' || !safeComment) return false;

      const existingMessages = existing.issue?.messages ?? [];
      if (existingMessages.length >= LIMITS.maxIssueMessages) {
        setCloudError(`This conversation has reached the ${LIMITS.maxIssueMessages}-message limit.`);
        return false;
      }

      const nowIso = new Date().toISOString();
      const newEntry: JobIssueMessage = {
        id: makeSafeId('msg'),
        sender: 'user',
        kind: 'feedback',
        body: safeComment,
        createdAt: nowIso,
      };
      const nextIssue: JobIssueData = {
        issueType: 'user',
        raisedBy: 'user',
        state: 'CHANGES_REQUESTED',
        messages: [...existingMessages, newEntry],
        userRepliedToCurrentIssue: true,
        lastUserReplyAt: nowIso,
        lastAgentMessageAt: existing.issue?.lastAgentMessageAt ?? null,
        hasUnreadForUser: false,
        hasUnreadForAgent: true,
        workingAt: null,
        resolvedAt: null,
        abortedAt: null,
      };

      const path = `users/${uid}/jobs/${id}`;
      const patch = {
        status: 'CHANGES_REQUESTED',
        stage: 'queued',
        queueStatus: 'pending',
        humanInputs: truncate(comment, LIMITS.maxHumanInputs),
        issue: serializeJobIssue(nextIssue, { lastUserReplyAt: Timestamp.now() }),
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), patch);
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path, Object.keys(patch));
      }
    },
    [uid, surfaceWriteError],
  );

  const pickUpQueuedJob = useCallback(
    async (id: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (!existing || existing.status !== 'QUEUED') return false;
      const path = `users/${uid}/jobs/${id}`;
      const patch = {
        status: 'PROCESSING',
        stage: 'queued',
        queueStatus: 'working',
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), patch);
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path, Object.keys(patch));
      }
    },
    [uid, surfaceWriteError],
  );

  const completeJob = useCallback(
    async (id: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (!existing || existing.status !== 'PROCESSING') return false;
      const path = `users/${uid}/jobs/${id}`;
      const patch = {
        status: 'COMPLETED',
        stage: 'queued',
        queueStatus: 'done',
        completedAt: serverTimestamp(),
        processedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), patch);
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path, Object.keys(patch));
      }
    },
    [uid, surfaceWriteError],
  );

  const raiseAgentIssue = useCallback(
    async (id: string, comment: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      const safeComment = truncate(comment, LIMITS.maxIssueMessage);
      if (!existing || existing.status !== 'PROCESSING' || !safeComment) return false;

      const existingMessages = existing.issue?.messages ?? [];
      if (existingMessages.length >= LIMITS.maxIssueMessages) {
        setCloudError(`This conversation has reached the ${LIMITS.maxIssueMessages}-message limit.`);
        return false;
      }

      const nowIso = new Date().toISOString();
      const newEntry: JobIssueMessage = {
        id: makeSafeId('msg'),
        sender: 'agent',
        kind: 'issue_report',
        body: safeComment,
        createdAt: nowIso,
      };
      const nextIssue: JobIssueData = {
        issueType: 'agent',
        raisedBy: 'agent',
        state: 'ISSUE',
        messages: [...existingMessages, newEntry],
        userRepliedToCurrentIssue: false,
        lastUserReplyAt: existing.issue?.lastUserReplyAt ?? null,
        lastAgentMessageAt: nowIso,
        hasUnreadForUser: true,
        hasUnreadForAgent: false,
        workingAt: null,
        resolvedAt: null,
        abortedAt: null,
      };

      const path = `users/${uid}/jobs/${id}`;
      const patch = {
        status: 'ISSUE',
        stage: 'queued',
        queueStatus: 'pending',
        issue: serializeJobIssue(nextIssue, { lastAgentMessageAt: Timestamp.now() }),
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), patch);
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path, Object.keys(patch));
      }
    },
    [uid, surfaceWriteError],
  );

  const pickUpIssue = useCallback(
    async (id: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (
        !existing ||
        !existing.issue ||
        (existing.status !== 'CHANGES_REQUESTED' && existing.status !== 'PENDING')
      ) {
        return false;
      }
      const nowIso = new Date().toISOString();
      const nextIssue: JobIssueData = {
        ...existing.issue,
        state: 'WORKING',
        workingAt: nowIso,
        hasUnreadForAgent: false,
      };
      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          status: 'WORKING',
          stage: 'queued',
          queueStatus: 'pending',
          issue: serializeJobIssue(nextIssue, { workingAt: Timestamp.now() }),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const replyUserIssue = useCallback(
    async (id: string, comment: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      const safeComment = truncate(comment, LIMITS.maxIssueMessage);
      if (
        !existing ||
        !existing.issue ||
        !safeComment ||
        (existing.status !== 'ISSUE' && existing.status !== 'PENDING')
      ) {
        return false;
      }
      if (existing.status === 'ISSUE' && existing.issue.issueType !== 'agent') return false;
      if (existing.issue.messages.length >= LIMITS.maxIssueMessages) {
        setCloudError(`This conversation has reached the ${LIMITS.maxIssueMessages}-message limit.`);
        return false;
      }

      const nowIso = new Date().toISOString();
      const newEntry: JobIssueMessage = {
        id: makeSafeId('msg'),
        sender: 'user',
        kind: 'reply',
        body: safeComment,
        createdAt: nowIso,
      };
      const nextIssue: JobIssueData = {
        ...existing.issue,
        state: 'PENDING',
        messages: [...existing.issue.messages, newEntry],
        userRepliedToCurrentIssue: true,
        lastUserReplyAt: nowIso,
        hasUnreadForUser: false,
        hasUnreadForAgent: true,
      };
      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          status: 'PENDING',
          stage: 'queued',
          queueStatus: 'pending',
          humanInputs: truncate(comment, LIMITS.maxHumanInputs),
          issue: serializeJobIssue(nextIssue, { lastUserReplyAt: Timestamp.now() }),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const replyAgentIssueChanges = useCallback(
    async (
      id: string,
      comment: string,
      documents?: JobDocumentInput[],
      aiModifications?: string,
    ): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      const safeComment = truncate(comment, LIMITS.maxIssueMessage);
      if (!existing || !existing.issue || existing.status !== 'WORKING' || !safeComment) {
        return false;
      }
      if (existing.issue.messages.length >= LIMITS.maxIssueMessages) {
        setCloudError(`This conversation has reached the ${LIMITS.maxIssueMessages}-message limit.`);
        return false;
      }

      const nowIso = new Date().toISOString();
      const newEntry: JobIssueMessage = {
        id: makeSafeId('msg'),
        sender: 'agent',
        kind: 'changes_reply',
        body: safeComment,
        createdAt: nowIso,
      };
      const nextIssue: JobIssueData = {
        ...existing.issue,
        state: 'PENDING',
        messages: [...existing.issue.messages, newEntry],
        lastAgentMessageAt: nowIso,
        hasUnreadForUser: true,
        hasUnreadForAgent: false,
      };
      const path = `users/${uid}/jobs/${id}`;
      const payload: Record<string, unknown> = {
        status: 'PENDING',
        stage: 'queued',
        queueStatus: 'pending',
        issue: serializeJobIssue(nextIssue, { lastAgentMessageAt: Timestamp.now() }),
        updatedAt: serverTimestamp(),
      };
      if (documents !== undefined) {
        payload.documents = sanitizeJobDocuments(documents);
      }
      if (aiModifications !== undefined) {
        payload.aiModifications = truncate(aiModifications, LIMITS.maxAiModifications);
      }
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), payload);
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const askAgentIssueQuestion = useCallback(
    async (id: string, question: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      const safeQuestion = truncate(question, LIMITS.maxIssueMessage);
      if (!existing || !existing.issue || existing.status !== 'WORKING' || !safeQuestion) {
        return false;
      }
      if (existing.issue.messages.length >= LIMITS.maxIssueMessages) {
        setCloudError(`This conversation has reached the ${LIMITS.maxIssueMessages}-message limit.`);
        return false;
      }

      const nowIso = new Date().toISOString();
      const newEntry: JobIssueMessage = {
        id: makeSafeId('msg'),
        sender: 'agent',
        kind: 'question',
        body: safeQuestion,
        createdAt: nowIso,
      };
      const nextIssue: JobIssueData = {
        ...existing.issue,
        state: 'PENDING',
        messages: [...existing.issue.messages, newEntry],
        lastAgentMessageAt: nowIso,
        hasUnreadForUser: true,
        hasUnreadForAgent: false,
      };
      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          status: 'PENDING',
          stage: 'queued',
          queueStatus: 'pending',
          issue: serializeJobIssue(nextIssue, { lastAgentMessageAt: Timestamp.now() }),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const resolveJobIssue = useCallback(
    async (id: string, actor: 'user' | 'agent'): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (!existing || !existing.issue) return false;
      if (existing.issue.issueType !== actor) return false;

      if (actor === 'user' && existing.status !== 'PENDING') return false;
      if (
        actor === 'agent' &&
        (existing.status !== 'WORKING' || !existing.issue.userRepliedToCurrentIssue)
      ) {
        return false;
      }

      const nowIso = new Date().toISOString();
      const resolutionMsg: JobIssueMessage = {
        id: makeSafeId('msg'),
        sender: actor,
        kind: 'resolution',
        body:
          actor === 'user'
            ? 'User marked this issue Resolved — moved automatically to Approved / Queue as QUEUED.'
            : 'Agent reviewed user input and marked this issue Resolved — moved automatically to Approved / Queue as QUEUED.',
        createdAt: nowIso,
      };

      const nextMessages =
        existing.issue.messages.length < LIMITS.maxIssueMessages
          ? [...existing.issue.messages, resolutionMsg]
          : existing.issue.messages;

      const nextIssue: JobIssueData = {
        ...existing.issue,
        state: 'RESOLVED',
        messages: nextMessages,
        resolvedAt: nowIso,
        hasUnreadForAgent: actor === 'user',
        hasUnreadForUser: actor === 'agent',
      };

      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          status: 'QUEUED',
          stage: 'queued',
          queueStatus: 'pending',
          issue: serializeJobIssue(nextIssue, { resolvedAt: Timestamp.now() }),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const abortJobIssue = useCallback(
    async (id: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (
        !existing ||
        !existing.issue ||
        (existing.status !== 'CHANGES_REQUESTED' &&
          existing.status !== 'ISSUE' &&
          existing.status !== 'PENDING' &&
          existing.status !== 'WORKING')
      ) {
        return false;
      }

      const nowIso = new Date().toISOString();
      const abortMsg: JobIssueMessage = {
        id: makeSafeId('msg'),
        sender: 'user',
        kind: 'resolution',
        body: 'User aborted this issue — job moved to Rejected.',
        createdAt: nowIso,
      };

      const nextMessages =
        existing.issue.messages.length < LIMITS.maxIssueMessages
          ? [...existing.issue.messages, abortMsg]
          : existing.issue.messages;

      const nextIssue: JobIssueData = {
        ...existing.issue,
        state: 'ABORTED',
        messages: nextMessages,
        abortedAt: nowIso,
        hasUnreadForAgent: false,
        hasUnreadForUser: false,
      };

      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          status: 'ABORTED',
          stage: 'queued',
          queueStatus: 'pending',
          abortedAt: serverTimestamp(),
          issue: serializeJobIssue(nextIssue, { abortedAt: Timestamp.now() }),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const markJobIssueSeen = useCallback(
    async (id: string, viewer: 'user' | 'agent'): Promise<void> => {
      if (!uid) return;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (!existing || !existing.issue) return;
      if (
        existing.status === 'REJECTED' ||
        existing.status === 'ABORTED' ||
        existing.status === 'COMPLETED'
      ) {
        return;
      }
      if (viewer === 'agent' && !existing.issue.hasUnreadForAgent) return;
      if (viewer === 'user' && !existing.issue.hasUnreadForUser) return;

      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          [viewer === 'agent' ? 'issue.hasUnreadForAgent' : 'issue.hasUnreadForUser']: false,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const setQueueStatus = useCallback(
    async (id: string, status: QueueStatus): Promise<boolean> => {
      if (status === 'working') {
        return pickUpQueuedJob(id);
      }
      return true;
    },
    [pickUpQueuedJob],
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
            updatedAt: Timestamp.now(),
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

  const markJobUpdateInterview = useCallback(
    async (id: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (!existing) return false;
      const path = `users/${uid}/jobs/${id}`;
      const headline =
        existing.update.status !== 'waiting' && existing.update.headline.trim()
          ? existing.update.headline
          : 'Interview stage';
      const summary =
        existing.update.status !== 'waiting' && existing.update.summary.trim()
          ? existing.update.summary
          : 'Manually marked as Interview stage from Completed.';
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          update: {
            status: 'interview',
            headline: truncate(headline, LIMITS.maxUpdateHeadline),
            summary: truncate(summary, LIMITS.maxUpdateSummary),
            updatedAt: Timestamp.now(),
            read: true,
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

  const markJobUpdateRejected = useCallback(
    async (id: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (!existing) return false;
      const path = `users/${uid}/jobs/${id}`;
      const headline =
        existing.update.status !== 'waiting' && existing.update.headline.trim()
          ? existing.update.headline
          : 'Application marked as rejected';
      const summary =
        existing.update.status !== 'waiting' && existing.update.summary.trim()
          ? existing.update.summary
          : 'Manually marked as rejected from Completed.';
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          update: {
            status: 'rejected',
            headline: truncate(headline, LIMITS.maxUpdateHeadline),
            summary: truncate(summary, LIMITS.maxUpdateSummary),
            updatedAt: Timestamp.now(),
            read: true,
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

  const deleteJobUpdate = useCallback(
    async (id: string): Promise<boolean> => {
      if (!uid) return false;
      const existing = jobsRef.current.find((j) => j.id === id);
      if (!existing) return false;
      const path = `users/${uid}/jobs/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'jobs', id), {
          update: {
            status: 'waiting',
            headline: 'Waiting for application update',
            summary: '',
            updatedAt: null,
            read: true,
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

  const createIssue = useCallback(
    async (input: CreateIssueInput): Promise<boolean> => {
      if (!uid) return false;
      const targetJob = jobsRef.current.find((j) => j.id === input.jobId);
      const message = truncate(input.message, LIMITS.maxIssueMessage);
      if (!targetJob || !message) return false;

      const createdBy: IssueSender = input.createdBy === 'user' ? 'user' : 'agent';
      const source = input.source === 'job_feedback' ? 'job_feedback' : 'manual';
      const currentIssues = issuesRef.current as IssueRecord[];
      const maxSerial = currentIssues.reduce((max, i) => Math.max(max, i.serialNumber), 0);
      const nextIssueSerial = Math.min(maxSerial + 1, LIMITS.maxSerialNumber);
      const issueId = makeSafeId('iss');
      const path = `users/${uid}/issues/${issueId}`;
      const initialEntry: IssueMessage = {
        id: makeSafeId('msg'),
        sender: createdBy,
        body: message,
        createdAt: new Date().toISOString(),
      };

      try {
        await setDoc(doc(db, 'users', uid, 'issues', issueId), {
          ownerId: uid,
          serialNumber: nextIssueSerial,
          jobId: targetJob.id,
          jobSerialNumber: Math.min(Math.max(1, targetJob.serialNumber), LIMITS.maxSerialNumber),
          jobTitle: truncate(targetJob.title, LIMITS.maxTitle) || 'Untitled Job',
          company: truncate(targetJob.company, LIMITS.maxCompany),
          message,
          userReply: createdBy === 'user' ? message : '',
          messages: [initialEntry],
          status: 'waiting_for_user',
          createdBy,
          source,
          repliedAt: createdBy === 'user' ? serverTimestamp() : null,
          lastUserReplyAt: createdBy === 'user' ? serverTimestamp() : null,
          lastAgentMessageAt: createdBy === 'agent' ? serverTimestamp() : null,
          hasUnreadForAgent: createdBy === 'user',
          hasUnreadForUser: createdBy === 'agent',
          workingAt: null,
          reviewedAt: null,
          resolvedAt: null,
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

  // Atomically syncs Human Inputs on the job, resets queued job status to 'pending',
  // and creates or appends to the job's AI Modifications <-> Human Inputs issue thread.
  const submitJobFeedback = useCallback(
    async (jobId: string, feedback: string): Promise<string | null> => {
      if (!uid) return null;
      const targetJob = jobsRef.current.find((j) => j.id === jobId);
      const safeBody = truncate(feedback, LIMITS.maxIssueMessage);
      const safeInputs = truncate(feedback, LIMITS.maxHumanInputs);
      if (!targetJob || !safeBody) return null;

      const currentIssues = issuesRef.current as IssueRecord[];
      const existingThread = currentIssues
        .filter(
          (i) =>
            i.jobId === jobId &&
            i.source === 'job_feedback' &&
            i.messages.length < LIMITS.maxIssueMessages,
        )
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];

      const nowIso = new Date().toISOString();
      const jobDocRef = doc(db, 'users', uid, 'jobs', jobId);
      const targetIssueId = existingThread ? existingThread.id : makeSafeId('iss');
      const issueDocRef = doc(db, 'users', uid, 'issues', targetIssueId);

      try {
        const batch = writeBatch(db);
        const now = serverTimestamp();

        const jobPatch: Record<string, unknown> = {
          humanInputs: safeInputs,
          updatedAt: now,
        };
        if (targetJob.stage === 'queued' && targetJob.queueStatus !== 'pending') {
          jobPatch.queueStatus = 'pending';
        }
        batch.update(jobDocRef, jobPatch);

        const userMsg: IssueMessage = {
          id: makeSafeId('msg'),
          sender: 'user',
          body: safeBody,
          createdAt: nowIso,
        };

        if (existingThread) {
          const isLegacy = legacyIssueIdsRef.current.has(existingThread.id);
          batch.update(issueDocRef, {
            messages: isLegacy
              ? [...existingThread.messages, userMsg].slice(-LIMITS.maxIssueMessages)
              : arrayUnion(userMsg),
            userReply: safeBody,
            status: 'waiting_for_user',
            repliedAt: now,
            lastUserReplyAt: now,
            hasUnreadForAgent: true,
            hasUnreadForUser: false,
            workingAt: null,
            reviewedAt: null,
            resolvedAt: null,
            updatedAt: now,
          });
        } else {
          const maxSerial = currentIssues.reduce((max, i) => Math.max(max, i.serialNumber), 0);
          const nextIssueSerial = Math.min(maxSerial + 1, LIMITS.maxSerialNumber);
          const aiMods = truncate(targetJob.aiModifications, LIMITS.maxIssueMessage);
          const seedMessages: IssueMessage[] = aiMods
            ? [
                {
                  id: makeSafeId('msg'),
                  sender: 'agent',
                  body: aiMods,
                  createdAt: targetJob.createdAt || nowIso,
                },
                userMsg,
              ]
            : [userMsg];

          batch.set(issueDocRef, {
            ownerId: uid,
            serialNumber: nextIssueSerial,
            jobId: targetJob.id,
            jobSerialNumber: Math.min(Math.max(1, targetJob.serialNumber), LIMITS.maxSerialNumber),
            jobTitle: truncate(targetJob.title, LIMITS.maxTitle) || 'Untitled Job',
            company: truncate(targetJob.company, LIMITS.maxCompany),
            message: aiMods || safeBody,
            userReply: safeBody,
            messages: seedMessages,
            status: 'waiting_for_user',
            createdBy: 'user',
            source: 'job_feedback',
            repliedAt: now,
            lastUserReplyAt: now,
            lastAgentMessageAt: null,
            hasUnreadForAgent: true,
            hasUnreadForUser: false,
            workingAt: null,
            reviewedAt: null,
            resolvedAt: null,
            createdAt: now,
            updatedAt: now,
          });
        }

        await batch.commit();
        return targetIssueId;
      } catch (error) {
        surfaceWriteError(error, OperationType.WRITE, `users/${uid}/issues/${targetIssueId}`);
        return null;
      }
    },
    [uid, surfaceWriteError],
  );

  const sendIssueMessage = useCallback(
    async (
      id: string,
      sender: IssueSender,
      body: string,
      nextStatus?: IssueStatus,
    ): Promise<boolean> => {
      if (!uid) return false;
      const currentIssues = issuesRef.current as IssueRecord[];
      const existing = currentIssues.find((i) => i.id === id);
      const safeBody = truncate(body, LIMITS.maxIssueMessage);
      if (!existing || !safeBody) return false;
      if (existing.messages.length >= LIMITS.maxIssueMessages) {
        setCloudError(
          `This issue thread has reached the ${LIMITS.maxIssueMessages}-message limit. Open a new issue to continue.`,
        );
        return false;
      }

      const path = `users/${uid}/issues/${id}`;
      const newEntry: IssueMessage = {
        id: makeSafeId('msg'),
        sender,
        body: safeBody,
        createdAt: new Date().toISOString(),
      };

      const isLegacy = legacyIssueIdsRef.current.has(id);
      const messagesField = isLegacy
        ? [...existing.messages, newEntry].slice(-LIMITS.maxIssueMessages)
        : arrayUnion(newEntry);

      try {
        if (sender === 'user') {
          const shouldReopenToPending =
            existing.status === 'marked_for_review' || existing.status === 'resolved';
          if (shouldReopenToPending) {
            await updateDoc(doc(db, 'users', uid, 'issues', id), {
              messages: messagesField,
              userReply: safeBody,
              status: 'waiting_for_user',
              repliedAt: serverTimestamp(),
              lastUserReplyAt: serverTimestamp(),
              hasUnreadForAgent: true,
              hasUnreadForUser: false,
              workingAt: null,
              reviewedAt: null,
              resolvedAt: null,
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(doc(db, 'users', uid, 'issues', id), {
              messages: messagesField,
              userReply: safeBody,
              repliedAt: serverTimestamp(),
              lastUserReplyAt: serverTimestamp(),
              hasUnreadForAgent: true,
              hasUnreadForUser: false,
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          const targetStatus: IssueStatus =
            nextStatus ??
            (existing.status === 'resolved'
              ? 'resolved'
              : existing.source === 'job_feedback' || existing.status === 'working'
                ? 'marked_for_review'
                : 'waiting_for_user');
          const agentPayload: Record<string, unknown> = {
            messages: messagesField,
            status: targetStatus,
            lastAgentMessageAt: serverTimestamp(),
            hasUnreadForUser: true,
            hasUnreadForAgent: false,
            resolvedAt: targetStatus === 'resolved' ? serverTimestamp() : null,
            updatedAt: serverTimestamp(),
          };
          if (targetStatus === 'working' && existing.status !== 'working') {
            agentPayload.workingAt = serverTimestamp();
          } else if (targetStatus !== 'working') {
            agentPayload.workingAt = null;
          }
          if (targetStatus === 'marked_for_review' && existing.status !== 'marked_for_review') {
            agentPayload.reviewedAt = serverTimestamp();
          } else if (targetStatus !== 'marked_for_review') {
            agentPayload.reviewedAt = null;
          }
          await updateDoc(doc(db, 'users', uid, 'issues', id), agentPayload);
        }
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const markIssueSeen = useCallback(
    async (id: string, viewer: IssueSender): Promise<void> => {
      if (!uid) return;
      const currentIssues = issuesRef.current as IssueRecord[];
      const existing = currentIssues.find((i) => i.id === id);
      if (!existing) return;
      if (viewer === 'agent' && !existing.hasUnreadForAgent) return;
      if (viewer === 'user' && !existing.hasUnreadForUser) return;
      const path = `users/${uid}/issues/${id}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'issues', id), {
          [viewer === 'agent' ? 'hasUnreadForAgent' : 'hasUnreadForUser']: false,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const setIssueStatus = useCallback(
    async (id: string, status: IssueStatus, actor: IssueSender = 'agent'): Promise<boolean> => {
      if (!uid) return false;
      const currentIssues = issuesRef.current as IssueRecord[];
      const existing = currentIssues.find((i) => i.id === id);
      if (existing && existing.status === status) return true;
      const path = `users/${uid}/issues/${id}`;
      const payload: Record<string, unknown> = {
        status,
        workingAt: status === 'working' ? serverTimestamp() : null,
        reviewedAt: status === 'marked_for_review' ? serverTimestamp() : null,
        resolvedAt: status === 'resolved' ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      };
      if (actor === 'user') {
        payload.hasUnreadForAgent = true;
        payload.hasUnreadForUser = false;
      } else if (status === 'marked_for_review') {
        payload.hasUnreadForUser = true;
        payload.hasUnreadForAgent = false;
      }
      try {
        await updateDoc(doc(db, 'users', uid, 'issues', id), payload);
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.UPDATE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const deleteIssue = useCallback(
    async (id: string): Promise<boolean> => {
      if (!uid) return false;
      const path = `users/${uid}/issues/${id}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'issues', id));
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
          status: job.status,
          stage: job.stage,
          queueStatus: job.queueStatus,
          issue: job.issue ? serializeJobIssue(job.issue) : null,
          createdByAgent: job.createdByAgent,
          approvedAt: isoToTimestamp(job.approvedAt),
          processedAt: isoToTimestamp(job.processedAt),
          completedAt: isoToTimestamp(job.completedAt),
          rejectedAt: isoToTimestamp(job.rejectedAt),
          abortedAt: isoToTimestamp(job.abortedAt),
          update: {
            status: job.update.status,
            headline: truncate(job.update.headline, LIMITS.maxUpdateHeadline),
            summary: truncate(job.update.summary, LIMITS.maxUpdateSummary),
            updatedAt: isoToTimestamp(job.update.updatedAt),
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

  const savePreferences = useCallback(
    async (values: PreferenceValues): Promise<boolean> => {
      if (!uid) return false;
      const path = `users/${uid}/preferences/profile`;
      const payload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      for (const field of ALL_PREFERENCE_FIELDS) {
        if (field.type === 'static') {
          payload[field.key] = field.staticValue ?? '';
          continue;
        }
        const raw = values[field.key] ?? '';
        payload[field.key] =
          field.type === 'url'
            ? normalizeSafeUrl(raw)
            : truncate(raw, field.maxLength);
      }
      try {
        const docRef = doc(db, 'users', uid, 'preferences', 'profile');
        let exists = preferencesExistsRef.current;
        if (!exists) {
          const existingSnap = await getDoc(docRef);
          exists = existingSnap.exists();
          preferencesExistsRef.current = exists;
        }
        if (exists) {
          await updateDoc(docRef, payload);
        } else {
          await setDoc(docRef, {
            ownerId: uid,
            ...payload,
            createdAt: serverTimestamp(),
          });
          preferencesExistsRef.current = true;
        }
        return true;
      } catch (error) {
        return surfaceWriteError(error, OperationType.WRITE, path);
      }
    },
    [uid, surfaceWriteError],
  );

  const dataLoading = Boolean(
    user &&
      emailVerified &&
      (!workspaceReady || !jobsLoaded || !docsLoaded || !issuesLoaded || !preferencesLoaded),
  );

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
      issues,
      preferences,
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
      giveJobFeedback,
      pickUpQueuedJob,
      completeJob,
      raiseAgentIssue,
      pickUpIssue,
      replyUserIssue,
      replyAgentIssueChanges,
      askAgentIssueQuestion,
      resolveJobIssue,
      abortJobIssue,
      markJobIssueSeen,
      setQueueStatus,
      pushJobUpdate,
      simulateRandomUpdate,
      markUpdateRead,
      markAllUpdatesRead,
      markJobUpdateInterview,
      markJobUpdateRejected,
      deleteJobUpdate,
      addMasterDoc,
      updateMasterDoc,
      deleteMasterDoc,
      createIssue,
      submitJobFeedback,
      sendIssueMessage,
      markIssueSeen,
      setIssueStatus,
      deleteIssue,
      savePreferences,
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
      issues,
      preferences,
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
      giveJobFeedback,
      pickUpQueuedJob,
      completeJob,
      raiseAgentIssue,
      pickUpIssue,
      replyUserIssue,
      replyAgentIssueChanges,
      askAgentIssueQuestion,
      resolveJobIssue,
      abortJobIssue,
      markJobIssueSeen,
      setQueueStatus,
      pushJobUpdate,
      simulateRandomUpdate,
      markUpdateRead,
      markAllUpdatesRead,
      markJobUpdateInterview,
      markJobUpdateRejected,
      deleteJobUpdate,
      addMasterDoc,
      updateMasterDoc,
      deleteMasterDoc,
      createIssue,
      submitJobFeedback,
      sendIssueMessage,
      markIssueSeen,
      setIssueStatus,
      deleteIssue,
      savePreferences,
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
