'use client';

import { useDeferredValue, useMemo, useState } from 'react';

import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';

export type ReferenceOption = {
  value: string;
  label: string;
  meta?: Record<string, unknown>;
};

type ReferenceSelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: ReferenceOption[];
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  error?: string;
};

export function ReferenceSelect({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  loading,
  error,
}: ReferenceSelectProps) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);

  const filteredOptions = useMemo(() => {
    const normalizedQuery = deferredQuery.trim().toLowerCase();
    if (!normalizedQuery) {
      return options.slice(0, 200);
    }

    return options.filter((option) => option.label.toLowerCase().includes(normalizedQuery)).slice(0, 200);
  }, [deferredQuery, options]);

  const hiddenOptionsCount = Math.max(0, options.length - filteredOptions.length);

  return (
    <div className="space-y-2">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={placeholder ?? 'ابحث بالاسم أو الكود...'}
        disabled={disabled}
      />
      <Select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled || loading}>
        <option value="">{loading ? 'جاري تحميل الخيارات...' : 'اختر من القائمة...'}</option>
        {filteredOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
      {hiddenOptionsCount > 0 ? (
        <p className="text-xs text-muted">تم عرض أول {filteredOptions.length} خيار فقط لتخفيف الحمل.</p>
      ) : null}
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}
