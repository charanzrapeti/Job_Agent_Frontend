import type { JobRecord, MasterDocument, PushUpdateInput } from '../types';

export const STORAGE_KEY = 'jobpulse_shared_data_v2';
export const LEGACY_STORAGE_KEY = 'jobpulse_studio_state_v1';
export const SESSION_ROLE_KEY = 'jobpulse_session_role_v1';
export const SYNC_CHANNEL_NAME = 'jobpulse_realtime_sync_v2';

export const DOCUMENT_CATEGORY_OPTIONS = [
  { value: 'cv' as const, label: 'CV' },
  { value: 'motivation_letter' as const, label: 'Motivation Letter' },
  { value: 'others' as const, label: 'Others' },
];

export const DOCUMENT_CATEGORY_LABELS = {
  cv: 'CV',
  motivation_letter: 'Motivation Letter',
  others: 'Others',
} as const;

export const INITIAL_JOBS: JobRecord[] = [
  {
    id: 'job-001',
    serialNumber: 1,
    title: 'Senior Frontend Engineer — Design Systems',
    company: 'Northbeam Labs',
    location: 'Berlin, Germany',
    workMode: 'Hybrid',
    postedDate: '2026-12-22',
    applicationUrl: 'https://careers.northbeamlabs.example/jobs/senior-frontend-design-systems',
    description:
      'Northbeam Labs builds collaborative observability software for platform engineering teams across Europe. You will architect and maintain our React and TypeScript component library, define accessibility and theming tokens, and partner closely with product designers to ship crisp high-density dashboards.\n\nKey Responsibilities:\n- Own core React 19 UI primitives, tables, and form flows used by 12 product squads.\n- Improve rendering performance for large datasets exceeding 25,000 live rows.\n- Establish automated visual regression tests and clean documentation guidelines.\n- Mentor mid-level engineers on state architecture and WCAG AA accessibility.',
    aiModifications:
      '1. Reordered the Technical Experience section to place the React component library migration at the top.\n2. Highlighted measurable latency reductions (42% faster table filtering across enterprise views).\n3. Tailored the Motivation Letter opening paragraph to reference Northbeam’s focus on developer ergonomics and token-driven theming.\n4. Trimmed older backend coursework bullets to keep the CV strictly two pages.',
    humanInputs: '',
    documents: [
      {
        id: 'jdoc-001-cv',
        category: 'cv',
        title: 'Tailored CV — Northbeam Design Systems',
        overleafUrl: 'https://www.overleaf.com/project/northbeam-cv-tailored-001',
        description:
          'Promoted React 19 component library and design-token bullets. Retired older Java/PHP coursework skills and kept formatting to two pages.',
      },
      {
        id: 'jdoc-001-letter',
        category: 'motivation_letter',
        title: 'Motivation Letter — Northbeam Labs',
        overleafUrl: 'https://www.overleaf.com/project/northbeam-letter-001',
        description:
          'Focused opening on high-density observability tables, keyboard accessibility, and mentoring product squads.',
      },
    ],
    stage: 'filtered',
    queueStatus: 'pending',
    status: 'FILTERED',
    issue: null,
    createdAt: '2026-12-22T09:15:00.000Z',
    updatedAt: '2026-12-22T09:15:00.000Z',
    approvedAt: null,
    processedAt: null,
    completedAt: null,
    rejectedAt: null,
    abortedAt: null,
    createdByAgent: true,
    update: {
      status: 'waiting',
      headline: 'Waiting for application update',
      summary: 'No employer email update has been detected yet for this position.',
      updatedAt: null,
      read: true,
    },
  },
  {
    id: 'job-002',
    serialNumber: 2,
    title: 'Product Engineer — Web & Mobile Platform',
    company: 'Kestrel Mobility',
    location: 'Amsterdam, Netherlands',
    workMode: 'Remote (EU)',
    postedDate: '2026-12-23',
    applicationUrl: 'https://careers.kestrelmobility.example/jobs/product-engineer-web-mobile',
    description:
      'Join the core rider experience team at Kestrel Mobility to build responsive web portals and companion Android workflows for regional fleet operators. You will ship end-to-end features across TypeScript, React, REST APIs, and mobile-first touch layouts.\n\nWhat We Look For:\n- Strong command of modern React hooks, SPA navigation, and offline-resilient client state.\n- Comfort translating desktop analytics screens into clean touch-friendly mobile experiences.\n- Experience collaborating with automation and data engineering teammates.',
    aiModifications:
      '1. Emphasized cross-platform UX work bridging web dashboards with Android touch workflows.\n2. Added a concise summary bullet detailing client-side caching and optimistic UI state updates.\n3. Updated the Motivation Letter to highlight enthusiasm for sustainable urban transit tooling.',
    humanInputs: '',
    documents: [
      {
        id: 'jdoc-002-cv',
        category: 'cv',
        title: 'Tailored CV — Kestrel Mobility',
        overleafUrl: 'https://www.overleaf.com/project/kestrel-cv-tailored-002',
        description:
          'Highlighted responsive touch navigation, offline-friendly caching, and TypeScript API contracts. Retired legacy desktop-only UI mentions.',
      },
      {
        id: 'jdoc-002-letter',
        category: 'motivation_letter',
        title: 'Motivation Letter — Kestrel Mobility',
        overleafUrl: 'https://www.overleaf.com/project/kestrel-letter-002',
        description:
          'Connected previous fleet dashboard delivery directly to Kestrel’s regional mobility mission.',
      },
    ],
    stage: 'filtered',
    queueStatus: 'pending',
    status: 'FILTERED',
    issue: null,
    createdAt: '2026-12-23T11:30:00.000Z',
    updatedAt: '2026-12-23T11:30:00.000Z',
    approvedAt: null,
    processedAt: null,
    completedAt: null,
    rejectedAt: null,
    abortedAt: null,
    createdByAgent: true,
    update: {
      status: 'waiting',
      headline: 'Waiting for application update',
      summary: 'No employer email update has been detected yet for this position.',
      updatedAt: null,
      read: true,
    },
  },
  {
    id: 'job-003',
    serialNumber: 3,
    title: 'AI Workflow Interface Engineer',
    company: 'Alder Automation',
    location: 'Munich, Germany',
    workMode: 'Hybrid',
    postedDate: '2026-12-23',
    applicationUrl: 'https://careers.alderautomation.example/jobs/ai-workflow-interface-engineer',
    description:
      'Alder Automation designs human-in-the-loop review interfaces where specialists audit, annotate, and approve actions proposed by autonomous software agents. You will build review queues, diff views, structured feedback editors, and live notification feeds.\n\nKey Qualifications:\n- Proven experience building clean workflow tools with Ant Design or comparable component kits.\n- Keen eye for typography, scannable tables, and low-friction human approval flows.\n- Ability to iterate rapidly with research engineers on agent telemetry schemas.',
    aiModifications:
      '1. Featured human-in-the-loop queue UI and approval workflow design directly under the executive summary.\n2. Replaced generic web bullets with specific examples of Ant Design form validation and notification portals.\n3. Drafted a focused Motivation Letter explaining why calm, legible interfaces boost trust in autonomous agents.',
    humanInputs: '',
    documents: [
      {
        id: 'jdoc-003-cv',
        category: 'cv',
        title: 'Tailored CV — Alder Automation',
        overleafUrl: 'https://www.overleaf.com/project/alder-cv-tailored-003',
        description:
          'Added Ant Design review queue and live notification feed examples; moved e-commerce bullets lower.',
      },
      {
        id: 'jdoc-003-letter',
        category: 'motivation_letter',
        title: 'Motivation Letter — Alder Automation',
        overleafUrl: 'https://www.overleaf.com/project/alder-letter-003',
        description:
          'Centered on clarity and trust in human-in-the-loop agent review tools.',
      },
      {
        id: 'jdoc-003-other',
        category: 'others',
        title: 'Portfolio Architecture Note — Queue UX',
        overleafUrl: 'https://www.overleaf.com/project/alder-appendix-003',
        description:
          'One-page PDF appendix illustrating approval state machines and real-time sync patterns.',
      },
    ],
    stage: 'filtered',
    queueStatus: 'pending',
    status: 'FILTERED',
    issue: null,
    createdAt: '2026-12-23T16:10:00.000Z',
    updatedAt: '2026-12-23T16:10:00.000Z',
    approvedAt: null,
    processedAt: null,
    completedAt: null,
    rejectedAt: null,
    abortedAt: null,
    createdByAgent: true,
    update: {
      status: 'waiting',
      headline: 'Waiting for application update',
      summary: 'No employer email update has been detected yet for this position.',
      updatedAt: null,
      read: true,
    },
  },
  {
    id: 'job-004',
    serialNumber: 4,
    title: 'Full-Stack TypeScript Engineer',
    company: 'Helvetia Cloud Grid',
    location: 'Zurich, Switzerland',
    workMode: 'On-site / Flexible',
    postedDate: '2026-12-21',
    applicationUrl: 'https://careers.helvetiacloudgrid.example/jobs/fullstack-typescript-engineer',
    description:
      'Build internal energy scheduling dashboards and customer-facing portal features using React, TypeScript, Node.js, and modern SQL tooling. You will own API contracts from UI form inputs through background job scheduling and notification dispatch.\n\nResponsibilities:\n- Design reliable queue monitoring screens and status audit trails.\n- Pair with security engineers on clean role-based access views.\n- Maintain concise, tested React modules and responsive layouts.',
    aiModifications:
      '1. Strengthened the TypeScript and Node.js backend integration bullets to match the full-stack scope.\n2. Highlighted experience delivering accessible tabular dashboards and scheduled notification feeds.\n3. Aligned the Motivation Letter closing paragraph with Helvetia’s grid reliability mission.',
    humanInputs: '',
    documents: [
      {
        id: 'jdoc-004-cv',
        category: 'cv',
        title: 'Tailored CV — Helvetia Cloud Grid',
        overleafUrl: 'https://www.overleaf.com/project/helvetia-cv-tailored-004',
        description:
          'Expanded Node.js and SQL API ownership bullets; removed unrelated static marketing projects.',
      },
      {
        id: 'jdoc-004-letter',
        category: 'motivation_letter',
        title: 'Motivation Letter — Helvetia Cloud Grid',
        overleafUrl: 'https://www.overleaf.com/project/helvetia-letter-004',
        description:
          'Added explicit note on relocation readiness to Zurich and real-time scheduling work.',
      },
    ],
    stage: 'queued',
    queueStatus: 'working',
    status: 'PROCESSING',
    issue: null,
    createdAt: '2026-12-21T08:45:00.000Z',
    updatedAt: '2026-12-24T10:15:00.000Z',
    approvedAt: '2026-12-24T10:12:00.000Z',
    processedAt: null,
    completedAt: null,
    rejectedAt: null,
    abortedAt: null,
    createdByAgent: true,
    update: {
      status: 'waiting',
      headline: 'Waiting for application update',
      summary: 'Agent is currently applying for this role.',
      updatedAt: null,
      read: true,
    },
  },
  {
    id: 'job-005',
    serialNumber: 5,
    title: 'Frontend Architect — Healthcare Ops',
    company: 'ClaraMed Systems',
    location: 'London, United Kingdom',
    workMode: 'Remote (UK/EU)',
    postedDate: '2026-12-19',
    applicationUrl: 'https://careers.claramed.example/jobs/frontend-architect-healthcare-ops',
    description:
      'ClaraMed builds clinician scheduling and triage dashboards deployed in outpatient clinics. You will lead frontend architecture standards, accessibility audits, and crisp mobile web support for on-call staff.\n\nMust-Haves:\n- 5+ years delivering React + TypeScript SaaS products.\n- Experience with calm, high-legibility interfaces for time-critical review tasks.\n- Track record collaborating smoothly across design, clinical ops, and QA.',
    aiModifications:
      '1. Placed accessibility compliance and clinical scheduling dashboard projects at the top of Experience.\n2. Added bullet noting zero-downtime migration from legacy UI styles to design-token theming.\n3. Tuned the Motivation Letter tone toward reliability, clarity, and patient-first UX.',
    humanInputs: 'Keep the tone concise and avoid sounding overly corporate. Highlight mobile responsiveness.',
    documents: [
      {
        id: 'jdoc-005-cv',
        category: 'cv',
        title: 'Tailored CV — ClaraMed Systems',
        overleafUrl: 'https://www.overleaf.com/project/claramed-cv-tailored-005',
        description:
          'Emphasized WCAG AA audits, mobile web responsiveness, and calm scheduling UI patterns.',
      },
      {
        id: 'jdoc-005-letter',
        category: 'motivation_letter',
        title: 'Motivation Letter — ClaraMed Systems',
        overleafUrl: 'https://www.overleaf.com/project/claramed-letter-005',
        description:
          'Simplified tone to be direct and human; removed overly formal corporate phrasing.',
      },
    ],
    stage: 'queued',
    queueStatus: 'pending',
    status: 'QUEUED',
    issue: null,
    createdAt: '2026-12-19T13:20:00.000Z',
    updatedAt: '2026-12-20T14:05:00.000Z',
    approvedAt: '2026-12-20T14:05:00.000Z',
    processedAt: null,
    completedAt: null,
    rejectedAt: null,
    abortedAt: null,
    createdByAgent: true,
    update: {
      status: 'interview',
      headline: 'Interview invitation received',
      summary:
        'Email from ClaraMed Talent Team: Invited for a 45-minute technical & portfolio walkthrough next Tuesday at 14:00 CET.',
      updatedAt: '2026-12-24T17:42:00.000Z',
      read: false,
    },
  },
  {
    id: 'job-006',
    serialNumber: 6,
    title: 'Software Engineer — Analytics Studio',
    company: 'Veridian Metrics',
    location: 'Dublin, Ireland',
    workMode: 'Hybrid',
    postedDate: '2026-12-18',
    applicationUrl: 'https://careers.veridianmetrics.example/jobs/software-engineer-analytics-studio',
    description:
      'Help build next-generation reporting interfaces for finance and operations analysts. You will design spreadsheet-like filter views, report exporters, and scheduled summary notifications.',
    aiModifications:
      '1. Highlighted tabular data presentation, column sorting, and filter state persistence.\n2. Condensed early internship section to focus on shipping production web apps.',
    humanInputs: '',
    documents: [
      {
        id: 'jdoc-006-cv',
        category: 'cv',
        title: 'Tailored CV — Veridian Metrics',
        overleafUrl: 'https://www.overleaf.com/project/veridian-cv-tailored-006',
        description:
          'Brought data-grid virtualization and CSV export optimizations to the top summary.',
      },
      {
        id: 'jdoc-006-letter',
        category: 'motivation_letter',
        title: 'Motivation Letter — Veridian Metrics',
        overleafUrl: 'https://www.overleaf.com/project/veridian-letter-006',
        description:
          'Tailored to finance analytics reporting and fast client-side filtering.',
      },
    ],
    stage: 'queued',
    queueStatus: 'done',
    status: 'COMPLETED',
    issue: null,
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-23T11:15:00.000Z',
    approvedAt: '2026-12-20T09:30:00.000Z',
    processedAt: '2026-12-23T11:15:00.000Z',
    completedAt: '2026-12-23T11:15:00.000Z',
    rejectedAt: null,
    abortedAt: null,
    createdByAgent: true,
    update: {
      status: 'update',
      headline: 'Application submitted & confirmed',
      summary: 'Your tailored CV and Motivation Letter were submitted by the agent and confirmed by Veridian Metrics.',
      updatedAt: '2026-12-23T11:15:00.000Z',
      read: true,
    },
  },
];

export const INITIAL_MASTER_DOCUMENTS: MasterDocument[] = [
  {
    id: 'doc-cv-master',
    title: 'Master CV — Software & Product Engineering',
    category: 'cv',
    overleafUrl: 'https://www.overleaf.com/project/master-cv-engineering-2026',
    description:
      'Primary two-page LaTeX CV source containing all verified roles, metrics, and technical skills. Cloned by the agent for every tailored role.',
    updatedAt: '2026-12-20T15:10:00.000Z',
  },
  {
    id: 'doc-letter-master',
    title: 'Master Motivation Letter — Modular Template',
    category: 'motivation_letter',
    overleafUrl: 'https://www.overleaf.com/project/master-motivation-letter-2026',
    description:
      'Structured LaTeX cover letter template with interchangeable opening hook, impact paragraph, and company alignment closing block.',
    updatedAt: '2026-12-18T12:00:00.000Z',
  },
  {
    id: 'doc-cv-compact',
    title: 'Compact 1-Page CV — Startup & Mobile Roles',
    category: 'cv',
    overleafUrl: 'https://www.overleaf.com/project/compact-1page-cv-2026',
    description:
      'Tightly edited single-page variant prioritizing React, TypeScript, Android companion workflows, and rapid product delivery.',
    updatedAt: '2026-12-15T09:40:00.000Z',
  },
  {
    id: 'doc-ref-portfolio',
    title: 'Project Case Studies Appendix',
    category: 'others',
    overleafUrl: 'https://www.overleaf.com/project/project-appendix-notes-2026',
    description:
      'Reference sheet of approved project metrics, architecture highlights, and portfolio links used by the agent when writing AI edits.',
    updatedAt: '2026-12-12T18:20:00.000Z',
  },
];

export const SIMULATED_UPDATE_POOL: PushUpdateInput[] = [
  {
    status: 'interview',
    headline: 'Technical screen invitation received',
    summary:
      'Hiring manager email parsed: Would like to schedule a 30-minute introductory video call regarding your frontend architecture experience.',
  },
  {
    status: 'update',
    headline: 'Moved to hiring manager review',
    summary:
      'Recruiting email parsed: Your CV and Motivation Letter passed initial screening and are now under review by the engineering lead.',
  },
  {
    status: 'update',
    headline: 'Take-home task details shared',
    summary:
      'Follow-up email parsed: The team sent a link to an optional 2-hour component review exercise due next Friday.',
  },
  {
    status: 'rejected',
    headline: 'Application status: Rejected',
    summary:
      'Automated status email parsed: The position has been filled internally and your application will not advance further.',
  },
];
