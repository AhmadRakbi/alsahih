'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock3 } from 'lucide-react';

import { normalizeTimezoneValue } from '@/lib/app-settings';

type LiveClockCardProps = {
  timezone?: string | null;
};

const locale = 'en-US-u-nu-latn';
const dateLocale = 'ar-SY-u-ca-gregory-nu-latn';
const arabicMonthNames = [
  'كانون الثاني',
  'شباط',
  'آذار',
  'نيسان',
  'أيار',
  'حزيران',
  'تموز',
  'آب',
  'أيلول',
  'تشرين الأول',
  'تشرين الثاني',
  'كانون الأول',
];
const arabizedEnglishMonthNames = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

export function LiveClockCard({ timezone }: LiveClockCardProps) {
  const resolvedTimezone = useMemo(() => normalizeTimezoneValue(timezone), [timezone]);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());

    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, []);

  const { timeValueLabel, periodLabel } = useMemo(() => {
    if (!now) {
      return { timeValueLabel: '--:--:--', periodLabel: '' };
    }

    const parts = new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: resolvedTimezone,
    }).formatToParts(now);

    const hour = parts.find((part) => part.type === 'hour')?.value ?? '00';
    const minute = parts.find((part) => part.type === 'minute')?.value ?? '00';
    const second = parts.find((part) => part.type === 'second')?.value ?? '00';
    const numericHour = Number(hour);
    const twelveHour = numericHour % 12 || 12;
    const periodLabel = numericHour < 12 ? 'صباحًا' : 'مساءً';

    return {
      timeValueLabel: `${String(twelveHour).padStart(2, '0')}:${minute}:${second}`,
      periodLabel,
    };
  }, [now, resolvedTimezone]);

  const { dateValueLabel, weekdayLabel, arabicMonthLabel, englishMonthLabel } = useMemo(() => {
    if (!now) {
      return { dateValueLabel: '...', weekdayLabel: '', arabicMonthLabel: '', englishMonthLabel: '' };
    }

    const parts = new Intl.DateTimeFormat(dateLocale, {
      weekday: 'long',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: resolvedTimezone,
    }).formatToParts(now);

    const year = parts.find((part) => part.type === 'year')?.value ?? '';
    const month = parts.find((part) => part.type === 'month')?.value ?? '';
    const day = parts.find((part) => part.type === 'day')?.value ?? '';
    const weekday = parts.find((part) => part.type === 'weekday')?.value ?? '';
    const monthIndex = Math.max(1, Number(month) || 1) - 1;
    const normalizedDay = day.padStart(2, '0');
    const normalizedMonth = month.padStart(2, '0');

    return {
      dateValueLabel: `${year}-${normalizedMonth}-${normalizedDay}`.trim(),
      weekdayLabel: weekday,
      arabicMonthLabel: arabicMonthNames[monthIndex] ?? '',
      englishMonthLabel: arabizedEnglishMonthNames[monthIndex] ?? '',
    };
  }, [now, resolvedTimezone]);

  return (
    <div className="relative overflow-hidden rounded-[1.35rem] border border-accent/15 bg-gradient-to-br from-panel via-background to-accent-soft/30 px-3 py-2.5 shadow-sm lg:px-3.5 lg:py-3">
      <div className="pointer-events-none absolute -right-6 top-0 h-20 w-20 rounded-full bg-accent/10 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 left-0 h-16 w-16 rounded-full bg-accent/10 blur-3xl" />

      <div className="relative flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative min-w-0 flex-1 text-right min-h-[6.5rem]">
          <div className="flex flex-wrap items-start justify-end gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/15 bg-panel/85 px-2.5 py-0.5 text-[11px] font-semibold text-accent">
              <Clock3 className="h-3.5 w-3.5" />
              <span>توقيت مباشر</span>
            </span>
          </div>

          <p className="absolute right-2 top-3 z-10 text-right text-xs font-semibold text-accent lg:right-15 lg:top-0 lg:text-sm">
            الوقت الآن
          </p>

          <div className="mt-4 pr-[10.5rem] sm:mt-8 sm:pr-[15rem] lg:mt-9 lg:pr-[18rem]">
            <div className="mt-1 flex flex-wrap items-end justify-end gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-accent/10 bg-panel/90 px-4 py-1.5 text-base font-semibold text-muted shadow-sm lg:text-lg">
                <CalendarDays className="h-[1.05rem] w-[1.05rem] text-accent lg:h-5 lg:w-5" />
                <span>{weekdayLabel}</span>
                <span dir="ltr" className="[unicode-bidi:isolate]">
                  {dateValueLabel}
                </span>
                <span className="text-accent/60">/</span>
                <span>{arabicMonthLabel}</span>
                <span className="text-accent/60">/</span>
                <span>{englishMonthLabel}</span>
              </span>
            </div>
          </div>

          <div dir="rtl" className="absolute right-2 top-1/2 flex flex-row items-center gap-2 -translate-y-1/2 lg:right-3">
            <span
              dir="ltr"
              className="whitespace-nowrap text-[1.95rem] font-bold leading-none tracking-[0.08em] text-foreground [unicode-bidi:isolate] sm:text-[2.7rem]"
            >
              {timeValueLabel}
            </span>
            <span className="rounded-full border border-accent/15 bg-panel/90 px-3 py-1 text-xs font-semibold text-accent sm:text-sm">
              {periodLabel}
            </span>
          </div>
        </div>

        <div className="relative mx-auto h-20 w-20 shrink-0 sm:mx-0 lg:h-24 lg:w-24">
          <div className="absolute inset-0 rounded-full border border-accent/10 bg-accent/5 shadow-inner" />
          <div className="absolute inset-[4px] rounded-full border border-dashed border-accent/35 animate-[spin_18s_linear_infinite]" />
          <div className="absolute inset-[10px] rounded-full border border-white/50 bg-panel/95 shadow-lg">
            <div className="flex h-full w-full items-center justify-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent text-white shadow-lg shadow-accent/20 lg:h-14 lg:w-14">
                <Clock3 className="h-6 w-6 lg:h-7 lg:w-7" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
