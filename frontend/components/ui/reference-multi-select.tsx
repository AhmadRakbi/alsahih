'use client';

import { useDeferredValue, useMemo, useState } from 'react';

import { cn } from '@/lib/utils';

import { Input } from '@/components/ui/input';
import { ReferenceOption } from '@/components/ui/reference-select';

type ReferenceMultiSelectProps = {
  value: string[];
  onChange: (value: string[]) => void;
  options: ReferenceOption[];
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  error?: string;
};

export function ReferenceMultiSelect({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  loading,
  error,
}: ReferenceMultiSelectProps) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const selectedValues = useMemo(() => new Set(value), [value]);

  const filteredOptions = useMemo(() => {
    const normalizedQuery = deferredQuery.trim().toLowerCase();
    if (!normalizedQuery) {
      return options.slice(0, 200);
    }

    return options.filter((option) => option.label.toLowerCase().includes(normalizedQuery)).slice(0, 200);
  }, [deferredQuery, options]);

  const hiddenOptionsCount = Math.max(0, options.length - filteredOptions.length);

  const selectedPreview = useMemo(
    () => options.filter((option) => selectedValues.has(option.value)).map((option) => option.label).slice(0, 3),
    [options, selectedValues],
  );

  function toggleValue(nextValue: string) {
    if (selectedValues.has(nextValue)) {
      onChange(value.filter((item) => item !== nextValue));
      return;
    }

    onChange([...value, nextValue]);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>{loading ? 'جاري تحميل الخيارات...' : `تم تحديد ${value.length} من ${options.length}`}</span>
        {value.length > 0 ? (
          <button
            type="button"
            className="font-medium text-primary underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:opacity-60"
            onClick={() => onChange([])}
            disabled={disabled || loading}
          >
            مسح التحديد
          </button>
        ) : null}
      </div>

      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={placeholder ?? 'ابحث بالاسم أو الكود...'}
        disabled={disabled}
      />

      <div className="max-h-60 overflow-y-auto rounded-xl border border-border bg-panel">
        {filteredOptions.length === 0 ? (
          <div className="px-4 py-5 text-sm text-muted">
            {loading ? 'جاري تحميل الخيارات...' : error || 'لا توجد نتائج مطابقة.'}
          </div>
        ) : (
          filteredOptions.map((option, index) => {
            const checked = selectedValues.has(option.value);

            return (
              <label
                key={option.value}
                className={cn(
                  'flex cursor-pointer items-center gap-3 px-4 py-3 transition hover:bg-accent-soft/10',
                  index < filteredOptions.length - 1 && 'border-b border-border/70',
                  checked && 'bg-accent-soft/15',
                  (disabled || loading) && 'cursor-not-allowed opacity-70',
                )}
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border border-border accent-[var(--accent)]"
                  checked={checked}
                  disabled={disabled || loading}
                  onChange={() => toggleValue(option.value)}
                />
                <span className="text-sm text-foreground">{option.label}</span>
              </label>
            );
          })
        )}
      </div>

      {value.length > 0 ? (
        <p className="text-xs text-muted">
          المحدد: {selectedPreview.join('، ')}
          {value.length > selectedPreview.length ? ` +${value.length - selectedPreview.length}` : ''}
        </p>
      ) : null}

      {hiddenOptionsCount > 0 ? (
        <p className="text-xs text-muted">تم عرض أول {filteredOptions.length} خيار فقط لتخفيف الحمل.</p>
      ) : null}
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}
