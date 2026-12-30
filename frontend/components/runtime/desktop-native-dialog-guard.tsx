'use client';

import { useEffect } from 'react';
import type { AppRuntimeConfig } from '@shared/runtime/contracts';

type DesktopBridge = {
  requestWindowFocus?: () => Promise<boolean> | boolean;
};

type RuntimeWindow = Window & {
  __APP_RUNTIME_CONFIG__?: AppRuntimeConfig;
  __APP_DESKTOP__?: DesktopBridge;
  __APP_NATIVE_DIALOG_GUARD_INSTALLED__?: boolean;
};

type FocusSnapshot =
  | {
      element: HTMLInputElement | HTMLTextAreaElement;
      selectionStart: number | null;
      selectionEnd: number | null;
      selectionDirection: 'forward' | 'backward' | 'none' | null;
    }
  | {
      element: HTMLElement;
      selectionStart: null;
      selectionEnd: null;
      selectionDirection: null;
    }
  | null;

export function DesktopNativeDialogGuard() {
  useEffect(() => {
    const runtimeWindow = window as RuntimeWindow;
    if (
      runtimeWindow.__APP_RUNTIME_CONFIG__?.platform !== 'DESKTOP' ||
      runtimeWindow.__APP_NATIVE_DIALOG_GUARD_INSTALLED__
    ) {
      return;
    }

    const originalAlert = window.alert.bind(window);
    const originalConfirm = window.confirm.bind(window);
    const originalPrompt = window.prompt.bind(window);

    const requestDesktopFocus = async () => {
      try {
        await runtimeWindow.__APP_DESKTOP__?.requestWindowFocus?.();
      } catch {}

      try {
        window.focus();
      } catch {}
    };

    const captureFocusSnapshot = (): FocusSnapshot => {
      const activeElement = document.activeElement;
      if (!activeElement || activeElement === document.body) {
        return null;
      }

      if (activeElement instanceof HTMLInputElement || activeElement instanceof HTMLTextAreaElement) {
        return {
          element: activeElement,
          selectionStart: activeElement.selectionStart,
          selectionEnd: activeElement.selectionEnd,
          selectionDirection: activeElement.selectionDirection,
        };
      }

      if (activeElement instanceof HTMLElement) {
        return {
          element: activeElement,
          selectionStart: null,
          selectionEnd: null,
          selectionDirection: null,
        };
      }

      return null;
    };

    const restoreSnapshot = (snapshot: FocusSnapshot) => {
      if (!snapshot?.element || !document.contains(snapshot.element)) {
        return;
      }

      try {
        snapshot.element.focus({ preventScroll: true });
      } catch {
        try {
          snapshot.element.focus();
        } catch {}
      }

      if (!(snapshot.element instanceof HTMLInputElement || snapshot.element instanceof HTMLTextAreaElement)) {
        return;
      }

      if (snapshot.selectionStart === null || snapshot.selectionEnd === null) {
        return;
      }

      try {
        snapshot.element.setSelectionRange(
          snapshot.selectionStart,
          snapshot.selectionEnd,
          snapshot.selectionDirection ?? 'none',
        );
      } catch {}
    };

    const scheduleFocusRecovery = (snapshot: FocusSnapshot) => {
      const runRecovery = async () => {
        await requestDesktopFocus();
        restoreSnapshot(snapshot);
      };

      window.setTimeout(() => {
        void runRecovery();
      }, 0);

      window.setTimeout(() => {
        void runRecovery();
      }, 120);

      window.requestAnimationFrame(() => {
        void runRecovery();
      });
    };

    window.alert = ((message?: string) => {
      const snapshot = captureFocusSnapshot();
      originalAlert(message);
      scheduleFocusRecovery(snapshot);
    }) as typeof window.alert;

    window.confirm = ((message?: string) => {
      const snapshot = captureFocusSnapshot();
      const result = originalConfirm(message);
      scheduleFocusRecovery(snapshot);
      return result;
    }) as typeof window.confirm;

    window.prompt = ((message?: string, defaultValue?: string) => {
      const snapshot = captureFocusSnapshot();
      const result = originalPrompt(message, defaultValue);
      scheduleFocusRecovery(snapshot);
      return result;
    }) as typeof window.prompt;

    runtimeWindow.__APP_NATIVE_DIALOG_GUARD_INSTALLED__ = true;
  }, []);

  return null;
}
