export type UserRole = 'user' | 'agent' | null;

export type UserPage = 'jobs' | 'documents';

export type UserJobsTab = 'filtered' | 'queue' | 'updates' | 'issues';

export type AgentTab = 'assigned' | 'pending' | 'issues';

export type JobStage = 'filtered' | 'queued';

export type QueueStatus = 'pending' | 'working' | 'done';

export type UpdateStatus = 'waiting' | 'update' | 'interview' | 'rejected';

export type DocumentCategory = 'cv' | 'motivation_letter' | 'others';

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
  stage: JobStage;
  queueStatus: QueueStatus;
  createdAt: string;
  approvedAt: string | null;
  processedAt: string | null;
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

export type IssueStatus = 'open' | 'replied' | 'resolved';

export interface IssueRecord {
  id: string;
  serialNumber: number;
  jobId: string;
  jobSerialNumber: number;
  jobTitle: string;
  company: string;
  message: string;
  userReply: string;
  status: IssueStatus;
  repliedAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateIssueInput {
  jobId: string;
  message: string;
}

export interface SharedDataSnapshot {
  version: number;
  updatedAt: number;
  jobs: JobRecord[];
  masterDocuments: MasterDocument[];
}
