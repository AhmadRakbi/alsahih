'use client';

import {
  ChangeEvent,
  ForwardedRef,
  MutableRefObject,
  TextareaHTMLAttributes,
  forwardRef,
  useLayoutEffect,
  useRef,
} from 'react';

import { cn } from '@/lib/utils';

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, defaultValue, onChange, rows = 1, value, ...props }, ref) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    if (textareaRef.current) {
      resizeToContent(textareaRef.current);
    }
  }, [value, defaultValue]);

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    resizeToContent(event.currentTarget);
    onChange?.(event);
  }

  return (
    <textarea
      ref={(node) => assignTextareaRef(node, ref, textareaRef)}
      className={cn(
        'min-h-11 w-full resize-none overflow-hidden rounded-xl border border-border bg-panel px-4 py-2 text-sm leading-6 text-foreground outline-none transition placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/20',
        className,
      )}
      rows={rows}
      value={value}
      defaultValue={defaultValue}
      {...props}
      onChange={handleChange}
    />
  );
});

Textarea.displayName = 'Textarea';

function resizeToContent(textarea: HTMLTextAreaElement) {
  textarea.style.height = 'auto';
  textarea.style.height = `${textarea.scrollHeight}px`;
}

function assignTextareaRef(
  node: HTMLTextAreaElement | null,
  forwardedRef: ForwardedRef<HTMLTextAreaElement>,
  localRef: MutableRefObject<HTMLTextAreaElement | null>,
) {
  localRef.current = node;

  if (typeof forwardedRef === 'function') {
    forwardedRef(node);
    return;
  }

  if (forwardedRef) {
    forwardedRef.current = node;
  }
}
