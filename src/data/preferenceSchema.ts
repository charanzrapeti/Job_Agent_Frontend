export type PreferenceInputType =
  | 'text'
  | 'email'
  | 'tel'
  | 'url'
  | 'date'
  | 'textarea'
  | 'select'
  | 'static';

export interface PreferenceSelectOption {
  value: string;
  label: string;
}

export interface PreferenceFieldDef {
  key: string;
  label: string;
  type: PreferenceInputType;
  maxLength: number;
  placeholder?: string;
  hint?: string;
  options?: PreferenceSelectOption[];
  rows?: number;
  fullWidth?: boolean;
  mono?: boolean;
  staticValue?: string;
}

export interface PreferenceSectionDef {
  id: string;
  title: string;
  description: string;
  fields: PreferenceFieldDef[];
}

export const PREFERENCE_SECTIONS: PreferenceSectionDef[] = [
  {
    id: 'personal',
    title: 'Personal Information',
    description: 'Optional core contact and identity fields requested on most applications.',
    fields: [
      { key: 'firstName', label: 'First Name', type: 'text', maxLength: 100, placeholder: 'e.g. Charan' },
      { key: 'middleName', label: 'Middle Name', type: 'text', maxLength: 100, placeholder: 'Optional' },
      { key: 'lastName', label: 'Last Name', type: 'text', maxLength: 100, placeholder: 'e.g. Rapeti' },
      { key: 'preferredName', label: 'Preferred Name', type: 'text', maxLength: 100, placeholder: 'Optional' },
      { key: 'pronouns', label: 'Pronouns', type: 'text', maxLength: 60, placeholder: 'e.g. He/Him, She/Her, They/Them' },
      { key: 'email', label: 'Email ID', type: 'email', maxLength: 200, placeholder: 'name@example.com' },
      { key: 'phone', label: 'Phone Number', type: 'tel', maxLength: 60, placeholder: '+49 170 0000000', mono: true },
      { key: 'secondaryPhone', label: 'Secondary Phone', type: 'tel', maxLength: 60, placeholder: 'Optional', mono: true },
      { key: 'dateOfBirth', label: 'Date of Birth', type: 'date', maxLength: 20, mono: true },
      { key: 'nationality', label: 'Nationality / Citizenship', type: 'text', maxLength: 120, placeholder: 'e.g. Indian, German' },
    ],
  },
  {
    id: 'location',
    title: 'Address & Relocation',
    description: 'Current residence and relocation preferences for application screening.',
    fields: [
      { key: 'streetAddress', label: 'Street Address', type: 'text', maxLength: 240, placeholder: 'House / Street number and name', fullWidth: true },
      { key: 'addressLine2', label: 'Address Line 2', type: 'text', maxLength: 240, placeholder: 'Apartment, suite, floor (optional)', fullWidth: true },
      { key: 'city', label: 'City', type: 'text', maxLength: 120, placeholder: 'e.g. Berlin' },
      { key: 'stateProvince', label: 'State / Province / Region', type: 'text', maxLength: 120, placeholder: 'e.g. Berlin' },
      { key: 'postalCode', label: 'Postal / ZIP Code', type: 'text', maxLength: 40, placeholder: 'e.g. 10115', mono: true },
      { key: 'country', label: 'Country', type: 'text', maxLength: 120, placeholder: 'e.g. Germany' },
      { key: 'currentLocation', label: 'Current Location Summary', type: 'text', maxLength: 200, placeholder: 'e.g. Berlin, Germany' },
      {
        key: 'willingToRelocate',
        label: 'Willing to Relocate',
        type: 'select',
        maxLength: 20,
        options: [
          { value: 'yes', label: 'Yes' },
          { value: 'open', label: 'Open to discussion' },
          { value: 'no', label: 'No' },
        ],
      },
      { key: 'relocationLocations', label: 'Preferred Relocation Locations', type: 'text', maxLength: 400, placeholder: 'e.g. Munich, Amsterdam, London, Remote EU', fullWidth: true },
    ],
  },
  {
    id: 'authorization',
    title: 'Work Authorization & Visa',
    description: 'Legal eligibility, sponsorship, and license answers commonly asked by ATS forms.',
    fields: [
      {
        key: 'workAuthorized',
        label: 'Authorized to Work in Target Country',
        type: 'select',
        maxLength: 20,
        options: [
          { value: 'yes', label: 'Yes' },
          { value: 'no', label: 'No' },
        ],
      },
      {
        key: 'requiresSponsorship',
        label: 'Requires Visa Sponsorship',
        type: 'select',
        maxLength: 20,
        options: [
          { value: 'no', label: 'No — not required' },
          { value: 'yes', label: 'Yes — now' },
          { value: 'future', label: 'Yes — in the future' },
        ],
      },
      { key: 'visaStatus', label: 'Current Visa / Residency Status', type: 'text', maxLength: 200, placeholder: 'e.g. Citizen, EU Blue Card, Student Visa' },
      { key: 'workPermitCountries', label: 'Countries Authorized to Work In', type: 'text', maxLength: 300, placeholder: 'e.g. Germany, India' },
      {
        key: 'driversLicense',
        label: "Driver's License",
        type: 'select',
        maxLength: 20,
        options: [
          { value: 'yes', label: 'Yes' },
          { value: 'no', label: 'No' },
        ],
      },
      { key: 'driversLicenseDetails', label: "Driver's License Class / Notes", type: 'text', maxLength: 160, placeholder: 'e.g. Class B (EU), own vehicle' },
    ],
  },
  {
    id: 'work_preferences',
    title: 'Work Preferences & Availability',
    description: 'Preferred work mode, hours, notice period, and travel flexibility.',
    fields: [
      {
        key: 'preferredWorkMode',
        label: 'Preferred Work Mode',
        type: 'select',
        maxLength: 20,
        options: [
          { value: 'remote', label: 'Remote' },
          { value: 'hybrid', label: 'Hybrid' },
          { value: 'onsite', label: 'On-site' },
          { value: 'flexible', label: 'Flexible / Any' },
        ],
      },
      { key: 'employmentType', label: 'Employment Type', type: 'text', maxLength: 160, placeholder: 'e.g. Full-time, Part-time, Working Student' },
      { key: 'hoursPerWeek', label: 'Preferred Hours per Week', type: 'text', maxLength: 40, placeholder: 'e.g. 40 hrs/week', mono: true },
      {
        key: 'earliestStartDate',
        label: 'Earliest Start Date',
        type: 'static',
        maxLength: 40,
        staticValue: 'Immediate',
      },
      { key: 'noticePeriod', label: 'Notice Period', type: 'text', maxLength: 120, placeholder: 'e.g. Immediate, 2 weeks, 1 month' },
      {
        key: 'willingToTravel',
        label: 'Willingness to Travel',
        type: 'select',
        maxLength: 20,
        options: [
          { value: 'none', label: 'None / Minimal' },
          { value: 'up_to_25', label: 'Up to 25%' },
          { value: 'up_to_50', label: 'Up to 50%' },
          { value: 'frequent', label: 'Frequent travel OK' },
        ],
      },
    ],
  },
  {
    id: 'compensation',
    title: 'Compensation Expectations',
    description: 'Currency and expected hourly rate for applications that ask for compensation.',
    fields: [
      {
        key: 'salaryCurrency',
        label: 'Currency',
        type: 'select',
        maxLength: 16,
        options: [
          { value: 'EUR', label: 'EUR (€)' },
          { value: 'USD', label: 'USD ($)' },
          { value: 'GBP', label: 'GBP (£)' },
          { value: 'CHF', label: 'CHF' },
          { value: 'CAD', label: 'CAD ($)' },
          { value: 'INR', label: 'INR (₹)' },
        ],
      },
      { key: 'expectedHourlyRate', label: 'Expected Hourly Rate', type: 'text', maxLength: 80, placeholder: 'e.g. 20 / hr', mono: true },
    ],
  },
  {
    id: 'profiles',
    title: 'Profiles & Portfolio Links',
    description: 'Optional public URLs frequently requested in job application forms.',
    fields: [
      { key: 'linkedinUrl', label: 'LinkedIn URL', type: 'url', maxLength: 2048, placeholder: 'https://www.linkedin.com/in/...', fullWidth: true },
      { key: 'githubUrl', label: 'GitHub URL', type: 'url', maxLength: 2048, placeholder: 'https://github.com/...', fullWidth: true },
      { key: 'portfolioUrl', label: 'Portfolio / Personal Website', type: 'url', maxLength: 2048, placeholder: 'https://...', fullWidth: true },
      { key: 'resumeHeadline', label: 'Short Headline / Tagline', type: 'text', maxLength: 300, placeholder: 'One-line summary for profile headline fields', fullWidth: true },
      { key: 'otherLinks', label: 'Other Links', type: 'textarea', maxLength: 2000, rows: 2, placeholder: 'Google Scholar, Dribbble, Medium, etc. (one per line)', fullWidth: true },
    ],
  },
  {
    id: 'agent_notes',
    title: 'Extra Notes for Agent',
    description: 'Important instructions, preferences, and standing answers for the Agent to follow on every application.',
    fields: [
      {
        key: 'additionalNotes',
        label: 'Extra Notes & Instructions for Agent',
        type: 'textarea',
        maxLength: 5000,
        rows: 5,
        placeholder: 'Write any special instructions, standard answers, things to avoid, or extra guidance the agent should always keep in mind...',
        fullWidth: true,
      },
    ],
  },
];

export const ALL_PREFERENCE_FIELDS: PreferenceFieldDef[] = PREFERENCE_SECTIONS.flatMap(
  (section) => section.fields,
);

export const EDITABLE_PREFERENCE_FIELDS: PreferenceFieldDef[] = ALL_PREFERENCE_FIELDS.filter(
  (field) => field.type !== 'static',
);

export type PreferenceValues = Record<string, string>;

export function createEmptyPreferenceValues(): PreferenceValues {
  const result: PreferenceValues = {};
  for (const field of ALL_PREFERENCE_FIELDS) {
    result[field.key] = field.type === 'static' ? (field.staticValue ?? '') : '';
  }
  return result;
}

export function formatPreferenceDisplayValue(field: PreferenceFieldDef, raw: string): string {
  if (field.type === 'static') {
    return field.staticValue ?? '';
  }
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (field.type === 'select' && field.options) {
    const match = field.options.find((opt) => opt.value === trimmed);
    if (match) return match.label;
  }
  if (field.type === 'date') {
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (iso) {
      return `${iso[3]}/${iso[2]}/${iso[1].slice(2)}`;
    }
  }
  return trimmed;
}

export function buildPreferenceClipboardText(values: PreferenceValues): string {
  const lines: string[] = [];
  for (const section of PREFERENCE_SECTIONS) {
    const sectionLines: string[] = [];
    for (const field of section.fields) {
      const display = formatPreferenceDisplayValue(field, values[field.key] || '');
      if (display) {
        sectionLines.push(`${field.label}: ${display}`);
      }
    }
    if (sectionLines.length > 0) {
      lines.push(`=== ${section.title} ===`);
      lines.push(...sectionLines);
      lines.push('');
    }
  }
  return lines.join('\n').trim();
}
