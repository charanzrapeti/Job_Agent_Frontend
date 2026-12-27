import { useMemo, useState } from 'react';
import { App, Button, Empty } from 'antd';
import { Check, Copy, ExternalLink, Lock } from 'lucide-react';
import {
  buildPreferenceClipboardText,
  EDITABLE_PREFERENCE_FIELDS,
  formatPreferenceDisplayValue,
  PREFERENCE_SECTIONS,
} from '../data/preferenceSchema';
import { useAppStore } from '../store/useAppStore';
import { formatTimestamp } from './StatusIndicator';

export function UserDetailsView() {
  const { preferences } = useAppStore();
  const { message } = App.useApp();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const filledCount = useMemo(() => {
    return EDITABLE_PREFERENCE_FIELDS.filter(
      (field) => (preferences.values[field.key] ?? '').trim().length > 0,
    ).length;
  }, [preferences.values]);

  const copyValue = async (key: string, label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      message.success(`Copied ${label}`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      message.error('Clipboard permission denied. Select and copy the text manually.');
    }
  };

  const handleCopyAll = async () => {
    const content = buildPreferenceClipboardText(preferences.values);
    if (!content) {
      message.info('No user details saved yet.');
      return;
    }
    try {
      await navigator.clipboard.writeText(content);
      setCopiedAll(true);
      message.success('Copied all saved user details');
      window.setTimeout(() => setCopiedAll(false), 1800);
    } catch {
      message.error('Clipboard permission denied. Select and copy the text manually.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm text-slate-600 m-0 inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span>Read-only reference — only the user can update these details in Preferences.</span>
          </p>
          <div className="font-mono-num text-xs text-slate-400">
            {filledCount} of {EDITABLE_PREFERENCE_FIELDS.length} optional fields provided
            {preferences.updatedAt ? ` · Last updated ${formatTimestamp(preferences.updatedAt)}` : ''}
          </div>
        </div>

        <Button
          type="default"
          icon={
            copiedAll ? (
              <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4" aria-hidden="true" />
            )
          }
          onClick={() => void handleCopyAll()}
          className="h-10 px-4 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          {copiedAll ? 'Copied All' : 'Copy All Details'}
        </Button>
      </div>

      <nav
        aria-label="User detail sections"
        className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium"
      >
        {PREFERENCE_SECTIONS.map((section) => {
          const sectionFilled = section.fields.filter(
            (f) => f.type === 'static' || (preferences.values[f.key] ?? '').trim().length > 0,
          ).length;
          return (
            <a
              key={section.id}
              href={`#agent-ud-${section.id}`}
              className={`transition-colors whitespace-nowrap ${
                sectionFilled > 0
                  ? 'text-slate-600 hover:text-indigo-700'
                  : 'text-slate-300 pointer-events-none'
              }`}
            >
              {section.title} ({sectionFilled})
            </a>
          );
        })}
      </nav>

      <div className="space-y-5">
        {PREFERENCE_SECTIONS.map((section) => {
          const populatedFields = section.fields.filter(
            (f) => f.type === 'static' || (preferences.values[f.key] ?? '').trim().length > 0,
          );
          if (populatedFields.length === 0) return null;

          return (
            <section
              key={section.id}
              id={`agent-ud-${section.id}`}
              className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 scroll-mt-24 space-y-4"
            >
              <div className="pb-3 border-b border-slate-100">
                <h2 className="font-display text-base font-semibold text-slate-900 m-0">
                  {section.title}
                </h2>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4 m-0">
                {populatedFields.map((field) => {
                  const rawValue = (preferences.values[field.key] ?? '').trim();
                  const displayValue = formatPreferenceDisplayValue(field, rawValue);
                  const isUrl = field.type === 'url' && /^https?:\/\//i.test(rawValue);
                  const isCopied = copiedKey === field.key;

                  return (
                    <div
                      key={field.key}
                      className={`group min-w-0 ${
                        field.fullWidth || field.type === 'textarea'
                          ? 'sm:col-span-2 lg:col-span-3'
                          : ''
                      }`}
                    >
                      <dt className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <span className="truncate">{field.label}</span>
                        <button
                          type="button"
                          onClick={() => void copyValue(field.key, field.label, displayValue)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium normal-case tracking-normal text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer shrink-0"
                          aria-label={`Copy ${field.label}`}
                        >
                          {isCopied ? (
                            <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span className="hidden sm:inline">{isCopied ? 'Copied' : 'Copy'}</span>
                        </button>
                      </dt>
                      <dd className="mt-1 m-0 text-sm text-slate-900 leading-relaxed break-words whitespace-pre-line">
                        {isUrl ? (
                          <a
                            href={rawValue}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-indigo-600 hover:text-indigo-800 hover:underline break-all"
                          >
                            <span>{rawValue}</span>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className={field.mono ? 'font-mono-num' : undefined}>
                            {displayValue}
                          </span>
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          );
        })}
      </div>

      {filledCount === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl py-8 px-6">
          <Empty
            description="Only default availability (Immediate) is set so far. Ask the user to fill out any optional details in Preferences."
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        </div>
      )}
    </div>
  );
}
