import { useEffect, useMemo, useState } from 'react';
import { App, Button, Input, Select } from 'antd';
import { RotateCcw, Save } from 'lucide-react';
import {
  createEmptyPreferenceValues,
  EDITABLE_PREFERENCE_FIELDS,
  PREFERENCE_SECTIONS,
  type PreferenceFieldDef,
  type PreferenceValues,
} from '../data/preferenceSchema';
import { useAppStore } from '../store/useAppStore';
import { formatTimestamp } from './StatusIndicator';

const { TextArea } = Input;

export function PreferencesView() {
  const { preferences, savePreferences } = useAppStore();
  const { message } = App.useApp();

  const [draft, setDraft] = useState<PreferenceValues>(() => ({
    ...createEmptyPreferenceValues(),
    ...preferences.values,
  }));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft({
      ...createEmptyPreferenceValues(),
      ...preferences.values,
    });
  }, [preferences.values]);

  const isDirty = useMemo(() => {
    return EDITABLE_PREFERENCE_FIELDS.some(
      (field) => (draft[field.key] ?? '') !== (preferences.values[field.key] ?? ''),
    );
  }, [draft, preferences.values]);

  const filledCount = useMemo(() => {
    return EDITABLE_PREFERENCE_FIELDS.filter(
      (field) => (draft[field.key] ?? '').trim().length > 0,
    ).length;
  }, [draft]);

  const handleFieldChange = (key: string, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleReset = () => {
    setDraft({
      ...createEmptyPreferenceValues(),
      ...preferences.values,
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const ok = await savePreferences(draft);
      if (ok) {
        message.success('Preferences saved — visible live in Agent User Details');
      }
    } finally {
      setSaving(false);
    }
  };

  const renderControl = (field: PreferenceFieldDef) => {
    if (field.type === 'static') {
      return (
        <div className="h-10 px-3 rounded-lg border border-slate-200 bg-[#F8FAFC] flex items-center text-sm font-medium text-slate-700">
          {field.staticValue}
        </div>
      );
    }

    const value = draft[field.key] ?? '';

    if (field.type === 'select') {
      return (
        <Select
          id={`pref-${field.key}`}
          allowClear
          value={value || undefined}
          placeholder="Select option"
          options={field.options}
          onChange={(val) => handleFieldChange(field.key, val ?? '')}
          className="w-full"
          size="large"
        />
      );
    }

    if (field.type === 'textarea') {
      return (
        <TextArea
          id={`pref-${field.key}`}
          value={value}
          rows={field.rows ?? 3}
          maxLength={field.maxLength}
          placeholder={field.placeholder}
          onChange={(e) => handleFieldChange(field.key, e.target.value)}
          className={field.mono ? 'font-mono-num' : undefined}
        />
      );
    }

    return (
      <Input
        id={`pref-${field.key}`}
        type={field.type === 'url' ? 'text' : field.type}
        size="large"
        value={value}
        maxLength={field.maxLength}
        allowClear={field.type === 'date'}
        placeholder={field.placeholder}
        onChange={(e) => handleFieldChange(field.key, e.target.value)}
        className={field.mono ? 'font-mono-num' : undefined}
      />
    );
  };

  return (
    <div className="min-h-[calc(100vh-60px)] bg-[#F8FAFC] flex flex-col">
      <div className="sticky top-[60px] z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-mono-num text-xs text-slate-500 whitespace-nowrap">
              {filledCount}/{EDITABLE_PREFERENCE_FIELDS.length} filled
            </span>
            {preferences.updatedAt && (
              <span className="font-mono-num text-xs text-slate-400 hidden sm:inline whitespace-nowrap">
                · Saved {formatTimestamp(preferences.updatedAt)}
              </span>
            )}
            {isDirty && (
              <span className="text-xs font-medium text-amber-700 whitespace-nowrap">
                · Unsaved changes
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isDirty && (
              <Button
                type="text"
                size="small"
                icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={handleReset}
                className="h-9 px-3 text-slate-600"
              >
                Reset
              </Button>
            )}
            <Button
              type="primary"
              loading={saving}
              disabled={!isDirty && Boolean(preferences.updatedAt)}
              icon={<Save className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void handleSave()}
              className="h-9 px-5 whitespace-nowrap"
            >
              Save Preferences
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-[1040px] w-full mx-auto px-4 sm:px-6 py-7 sm:py-9 space-y-8">
        <div className="space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 m-0">
            Preferences
          </h1>
          <p className="text-sm text-slate-500 m-0 max-w-2xl">
            Store your standard job application details once. Only you can edit these fields — they
            appear read-only in the Agent&apos;s User Details tab for quick reference while
            applying.
          </p>

          <nav
            aria-label="Preference sections"
            className="pt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium"
          >
            {PREFERENCE_SECTIONS.map((section) => (
              <a
                key={section.id}
                href={`#pref-section-${section.id}`}
                className="text-slate-600 hover:text-indigo-700 transition-colors whitespace-nowrap"
              >
                {section.title}
              </a>
            ))}
          </nav>
        </div>

        <div className="space-y-6">
          {PREFERENCE_SECTIONS.map((section) => (
            <section
              key={section.id}
              id={`pref-section-${section.id}`}
              className="bg-white border border-slate-200 rounded-xl p-5 sm:p-7 scroll-mt-32 space-y-5"
            >
              <div className="pb-4 border-b border-slate-100">
                <h2 className="font-display text-lg font-semibold text-slate-900 m-0">
                  {section.title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-1 mb-0">{section.description}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-4">
                {section.fields.map((field) => (
                  <div
                    key={field.key}
                    className={
                      field.fullWidth ? 'sm:col-span-2 lg:col-span-3 space-y-1.5' : 'space-y-1.5'
                    }
                  >
                    <label
                      htmlFor={`pref-${field.key}`}
                      className="block text-xs font-semibold text-slate-700"
                    >
                      {field.label}
                    </label>
                    {renderControl(field)}
                    {field.hint && <p className="text-[11px] text-slate-400 m-0">{field.hint}</p>}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="pt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            All fields are optional. Leave blank anything you prefer to answer per job.
          </span>
          <Button
            type="primary"
            size="large"
            loading={saving}
            icon={<Save className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void handleSave()}
            className="h-11 px-7 whitespace-nowrap"
          >
            Save Preferences
          </Button>
        </div>
      </div>
    </div>
  );
}
