import { ChangeEvent, InputHTMLAttributes, forwardRef } from 'react';

import { cn } from '@/lib/utils';

const arabicIndicDigits = '٠١٢٣٤٥٦٧٨٩';
const easternArabicIndicDigits = '۰۱۲۳۴۵۶۷۸۹';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, dir, inputMode, min, onChange, type, ...props }, ref) => {
    const isNumericInput = type === 'number';
    const allowNegative = !hasNonNegativeMin(min);

    function handleChange(event: ChangeEvent<HTMLInputElement>) {
      if (isNumericInput) {
        const normalizedValue = normalizeNumericInput(event.currentTarget.value, allowNegative);
        if (normalizedValue !== event.currentTarget.value) {
          event.currentTarget.value = normalizedValue;
        }
      }

      onChange?.(event);
    }

    return (
      <input
        ref={ref}
        className={cn(
          'h-11 w-full rounded-xl border border-border bg-panel px-4 text-sm text-foreground outline-none transition placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/20',
          isNumericInput && 'text-left [direction:ltr] tabular-nums',
          className,
        )}
        {...props}
        type={isNumericInput ? 'text' : type}
        dir={isNumericInput ? (dir ?? 'ltr') : dir}
        inputMode={isNumericInput ? (inputMode ?? 'decimal') : inputMode}
        min={min}
        onChange={handleChange}
      />
    );
  },
);

Input.displayName = 'Input';

function hasNonNegativeMin(min?: string | number) {
  if (min === undefined || min === null || min === '') {
    return false;
  }

  const parsed = Number(min);
  return Number.isFinite(parsed) && parsed >= 0;
}

function normalizeNumericInput(value: string, allowNegative: boolean) {
  const normalized = value
    .replace(/[٠-٩]/g, (digit) => String(arabicIndicDigits.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String(easternArabicIndicDigits.indexOf(digit)))
    .replace(/[−–—﹣－]/g, '-')
    .replace(/[٫,،]/g, '.')
    .replace(/[٬\s]/g, '');

  let result = '';
  let hasDecimalSeparator = false;
  let hasSign = false;

  for (const char of normalized) {
    if (char >= '0' && char <= '9') {
      result += char;
      continue;
    }

    if (char === '.' && !hasDecimalSeparator) {
      result += char;
      hasDecimalSeparator = true;
      continue;
    }

    if (char === '-' && allowNegative && !hasSign && result.length === 0) {
      result = '-';
      hasSign = true;
    }
  }

  return result;
}
