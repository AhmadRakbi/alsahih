'use client';

import { useEffect } from 'react';
import type { AppRuntimeConfig } from '@shared/runtime/contracts';

type DesktopBridge = {
  requestWindowFocus?: () => Promise<boolean> | boolean;
};

type RuntimeWindow = Window & {
  __APP_RUNTIME_CONFIG__?: AppRuntimeConfig;
  __APP_DESKTOP__?: DesktopBridge;
  __APP_DESKTOP_INPUT_FOCUS_GUARD_INSTALLED__?: boolean;
};

type EditableElement = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const EDITABLE_SELECTOR = [
  'input:not([type="hidden"])',
  'textarea',
  'select',
  '[contenteditable="true"]',
  '[contenteditable=""]',
].join(',');

export function DesktopInputFocusGuard() {
  useEffect(() => {
    const runtimeWindow = window as RuntimeWindow;
    if (
      runtimeWindow.__APP_RUNTIME_CONFIG__?.platform !== 'DESKTOP' ||
      runtimeWindow.__APP_DESKTOP_INPUT_FOCUS_GUARD_INSTALLED__
    ) {
      return;
    }

    runtimeWindow.__APP_DESKTOP_INPUT_FOCUS_GUARD_INSTALLED__ = true;

    let lastRecoveryAt = 0;

    const requestDesktopFocus = async () => {
      try {
        await runtimeWindow.__APP_DESKTOP__?.requestWindowFocus?.();
      } catch {}

      try {
        window.focus();
      } catch {}
    };

    const recoverEditableFocus = (element: Element | null) => {
      const editable = findEditableElement(element);
      if (!editable || !isElementWritable(editable)) {
        return;
      }

      const now = Date.now();
      if (now - lastRecoveryAt < 40) {
        return;
      }
      lastRecoveryAt = now;

      const runRecovery = async () => {
        await requestDesktopFocus();

        if (!document.contains(editable)) {
          return;
        }

        try {
          editable.focus({ preventScroll: true });
        } catch {
          try {
            editable.focus();
          } catch {}
        }
      };

      void runRecovery();
      window.setTimeout(() => void runRecovery(), 50);
      window.setTimeout(() => void runRecovery(), 180);
    };

    const handlePointerDown = (event: PointerEvent) => {
      recoverEditableFocus(event.target instanceof Element ? event.target : null);
    };

    const handleMouseDown = (event: MouseEvent) => {
      recoverEditableFocus(event.target instanceof Element ? event.target : null);
    };

    const handleFocusIn = (event: FocusEvent) => {
      recoverEditableFocus(event.target instanceof Element ? event.target : null);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        return;
      }

      recoverEditableFocus(document.activeElement);
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleVisibilityChange);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleVisibilityChange);
      runtimeWindow.__APP_DESKTOP_INPUT_FOCUS_GUARD_INSTALLED__ = false;
    };
  }, []);

  return null;
}

function findEditableElement(element: Element | null): HTMLElement | null {
  if (!element) {
    return null;
  }

  if (element.matches(EDITABLE_SELECTOR)) {
    return element as HTMLElement;
  }

  return element.closest<HTMLElement>(EDITABLE_SELECTOR);
}

function isElementWritable(element: HTMLElement) {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return !element.disabled && !element.readOnly;
  }

  if (element instanceof HTMLSelectElement) {
    return !element.disabled;
  }

  return element.isContentEditable;
}
