export type UserRole = 'user' | 'agent' | null;

export type UserPage = 'dashboard' | 'jobs' | 'updates' | 'documents' | 'preferences';

export type WorkflowTab = 'filtered' | 'queue' | 'issues' | 'completed';

export type UserJobsTab = WorkflowTab;

export type AgentTab = WorkflowTab | 'user_details';

export type JobStatus =
  | 'FILTERED'
  | 'QUEUED'
  | 'PROCESSING'
  | 'CHANGES_REQUESTED'
  | 'ISSUE'
  | 'PENDING'
  | 'WORKING'
  | 'RESOLVED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'ABORTED';

export type JobStage = 'filtered' | 'queued';

export type QueueStatus = 'pending' | 'working' | 'done';

export type UpdateStatus = 'waiting' | 'update' | 'interview' | 'rejected';

export type DocumentCategory = 'cv' | 'motivation_letter' | 'others';

export type IssueSender = 'agent' | 'user';

export type IssueRaiser = 'user' | 'agent';

export type JobIssueState =
  | 'CHANGES_REQUESTED'
  | 'ISSUE'
  | 'PENDING'
  | 'WORKING'
  | 'RESOLVED'
  | 'ABORTED';

export type IssueMessageKind =
  | 'feedback'
  | 'issue_report'
  | 'changes_reply'
  | 'question'
  | 'reply'
  | 'resolution';

export interface JobIssueMessage {
  id: string;
  sender: IssueSender;
  kind: IssueMessageKind;
  body: string;
  createdAt: string;
}

export interface JobIssueData {
  issueType: IssueRaiser;
  raisedBy: IssueRaiser;
  state: JobIssueState;
  messages: JobIssueMessage[];
  userRepliedToCurrentIssue: boolean;
  lastUserReplyAt: string | null;
  lastAgentMessageAt: string | null;
  hasUnreadForUser: boolean;
  hasUnreadForAgent: boolean;
  workingAt: string | null;
  resolvedAt: string | null;
  abortedAt: string | null;
}

export interface JobDocument {
  id: string;
  category: DocumentCategory;
  title: string;
  overleafUrl: string;
  description: string;
}

export interface JobUpdateInfo {
  status: UpdateStatus;
  headline: string;
  summary: string;
  updatedAt: string | null;
  read: boolean;
}

export interface JobRecord {
  id: string;
  serialNumber: number;
  title: string;
  company: string;
  location: string;
  workMode: string;
  postedDate: string;
  applicationUrl: string;
  description: string;
  aiModifications: string;
  humanInputs: string;
  documents: JobDocument[];
  status: JobStatus;
  stage: JobStage;
  queueStatus: QueueStatus;
  issue: JobIssueData | null;
  createdAt: string;
  updatedAt: string;
  approvedAt: string | null;
  processedAt: string | null;
  completedAt: string | null;
  rejectedAt: string | null;
  abortedAt: string | null;
  createdByAgent: boolean;
  update: JobUpdateInfo;
}

export type MasterDocCategory = DocumentCategory;

export interface MasterDocument {
  id: string;
  title: string;
  category: MasterDocCategory;
  overleafUrl: string;
  description: string;
  updatedAt: string;
}

export interface JobDocumentInput {
  id?: string;
  category: DocumentCategory;
  title: string;
  overleafUrl: string;
  description?: string;
}

export interface CreateOrUpdateJobInput {
  title: string;
  company?: string;
  location?: string;
  workMode?: string;
  postedDate?: string;
  applicationUrl?: string;
  description: string;
  aiModifications: string;
  documents: JobDocumentInput[];
}

export interface PushUpdateInput {
  status: Exclude<UpdateStatus, 'waiting'>;
  headline: string;
  summary: string;
}

// Legacy Issue collection types retained for backward-compatible store mapping
export type IssueStatus = 'waiting_for_user' | 'working' | 'marked_for_review' | 'resolved';
export type IssueSource = 'manual' | 'job_feedback';

export interface IssueMessage {
  id: string;
  sender: IssueSender;
  body: string;
  createdAt: string;
}

export interface IssueRecord {
  id: string;
  serialNumber: number;
  jobId: string;
  jobSerialNumber: number;
  jobTitle: string;
  company: string;
  message: string;
  userReply: string;
  messages: IssueMessage[];
  status: IssueStatus;
  createdBy: IssueSender;
  source: IssueSource;
  repliedAt: string | null;
  lastUserReplyAt: string | null;
  lastAgentMessageAt: string | null;
  hasUnreadForAgent: boolean;
  hasUnreadForUser: boolean;
  workingAt: string | null;
  reviewedAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateIssueInput {
  jobId: string;
  message: string;
  createdBy?: IssueSender;
  source?: IssueSource;
}

export interface UserPreferencesRecord {
  values: Record<string, string>;
  updatedAt: string | null;
}

export interface SharedDataSnapshot {
  version: number;
  updatedAt: number;
  jobs: JobRecord[];
  masterDocuments: MasterDocument[];
}
