import type {
  CreateOrUpdateJobInput,
  DocumentCategory,
  JobDocument,
  JobDocumentInput,
} from '../types';

// Exact limits synchronized with firebase-blueprint.json and firestore.rules
export const LIMITS = {
  maxIdLength: 128,
  maxDisplayName: 120,
  maxTitle: 200,
  maxCompany: 160,
  maxLocation: 160,
  maxWorkMode: 80,
  maxPostedDate: 10,
  maxDescription: 100000,
  maxAiModifications: 10000,
  maxHumanInputs: 10000,
  maxDocumentsPerJob: 10,
  maxDocDescription: 4000,
  maxUrl: 2048,
  maxUpdateHeadline: 240,
  maxUpdateSummary: 2000,
  maxIssueMessage: 5000,
  maxIssueReply: 5000,
  maxIssueMessages: 100,
  maxSerialNumber: 1000000,
} as const;

export function truncate(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

export function normalizeSafeUrl(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  const schemeMatch = /^(https?):\/\//i.exec(trimmed);
  const withScheme = schemeMatch
    ? `${schemeMatch[1].toLowerCase()}://${trimmed.slice(schemeMatch[0].length)}`
    : `https://${trimmed}`;
  if (withScheme.length > LIMITS.maxUrl) return '';
  if (!/^https?:\/\/.+/.test(withScheme)) return '';
  return withScheme;
}

export function normalizePostedDate(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  const isoMatch = /^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/.exec(trimmed);
  if (isoMatch) {
    return isoMatch[1];
  }
  return '';
}

export function normalizeCategory(raw: string | undefined): DocumentCategory {
  if (raw === 'cv' || raw === 'motivation_letter' || raw === 'others') return raw;
  return 'others';
}

export function sanitizeJobDocuments(inputs: JobDocumentInput[]): JobDocument[] {
  return inputs
    .filter((d) => d && (d.title?.trim() || d.overleafUrl?.trim()))
    .slice(0, LIMITS.maxDocumentsPerJob)
    .map((doc, idx) => {
      const safeId = (doc.id || `jdoc-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`)
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, LIMITS.maxIdLength);

      const category = normalizeCategory(doc.category);
      const fallbackTitle =
        category === 'cv'
          ? 'Tailored CV'
          : category === 'motivation_letter'
            ? 'Motivation Letter'
            : 'Supporting Document';

      return {
        id: safeId || `jdoc-${Date.now()}-${idx}`,
        category,
        title: truncate(doc.title, LIMITS.maxTitle) || fallbackTitle,
        overleafUrl: normalizeSafeUrl(doc.overleafUrl),
        description: truncate(doc.description, LIMITS.maxDocDescription),
      };
    });
}

export function sanitizeJobPayload(input: CreateOrUpdateJobInput) {
  return {
    title: truncate(input.title, LIMITS.maxTitle),
    company: truncate(input.company, LIMITS.maxCompany) || 'Independent Opportunity',
    location: truncate(input.location, LIMITS.maxLocation) || 'Remote',
    workMode: truncate(input.workMode, LIMITS.maxWorkMode) || 'Flexible',
    postedDate: normalizePostedDate(input.postedDate),
    applicationUrl: normalizeSafeUrl(input.applicationUrl),
    description: truncate(input.description, LIMITS.maxDescription),
    aiModifications: truncate(input.aiModifications, LIMITS.maxAiModifications),
    documents: sanitizeJobDocuments(input.documents || []),
  };
}
