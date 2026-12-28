import React, { useEffect, useRef } from 'react';
import { Moon, Sun, X } from 'lucide-react';
import { SettingsSubSection } from '../types';

interface SettingsInfoModalProps {
  section: Exclude<SettingsSubSection, 'api-keys' | 'privacy'> | null;
  theme: 'dark' | 'light';
  onSetTheme: (theme: 'dark' | 'light') => void;
  onClose: () => void;
}

export const SettingsInfoModal: React.FC<SettingsInfoModalProps> = ({
  section,
  theme,
  onSetTheme,
  onClose,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (section) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      const raf = window.requestAnimationFrame(() => {
        closeButtonRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(raf);
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [section]);

  useEffect(() => {
    if (!section) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusable = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [section, onClose]);

  if (!section) return null;

  const titles = {
    appearance: 'Appearance',
    shortcuts: 'Keyboard shortcuts',
    about: 'About ContextBridge',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-info-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <h2
            id="settings-info-title"
            className="text-base font-semibold text-[var(--text-primary)]"
          >
            {titles[section]}
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {section === 'appearance' && (
            <div className="space-y-3">
              <p className="text-xs text-[var(--text-secondary)]">
                Choose a gentle violet workspace palette designed for long
                reading and coding sessions.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onSetTheme('dark')}
                  className={`p-3.5 rounded-xl border text-left space-y-2 transition-colors cursor-pointer ${
                    theme === 'dark'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-alt)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Moon className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span className="text-[11px] font-mono text-[var(--text-muted)]">
                      #0C0912
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Dark Violet
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onSetTheme('light')}
                  className={`p-3.5 rounded-xl border text-left space-y-2 transition-colors cursor-pointer ${
                    theme === 'light'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-alt)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Sun className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span className="text-[11px] font-mono text-[var(--text-muted)]">
                      #F4F0FC
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Pale Lavender
                  </div>
                </button>
              </div>
            </div>
          )}

          {section === 'shortcuts' && (
            <div className="space-y-2.5 text-xs">
              {[
                { action: 'New conversation', keys: 'Ctrl + N' },
                { action: 'Back to Dashboard (from chat)', keys: 'Esc' },
              ].map((row) => (
                <div
                  key={row.action}
                  className="flex items-center justify-between py-2 border-b border-[var(--border-subtle)] last:border-b-0"
                >
                  <span className="text-[var(--text-secondary)]">
                    {row.action}
                  </span>
                  <kbd className="px-2 py-1 rounded-md bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-primary)]">
                    {row.keys}
                  </kbd>
                </div>
              ))}
            </div>
          )}

          {section === 'about' && (
            <div className="space-y-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                ContextBridge — Local-First Multi-LLM Memory
              </p>
              <p>
                Ask once across models, compare answers side by side, and carry
                one local SQLite memory store across cloud and offline models
                without vendor lock-in.
              </p>
              <p className="pt-2 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                Provider names and logos are trademarks of their owners.
                ContextBridge is not affiliated with or endorsed by them.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
