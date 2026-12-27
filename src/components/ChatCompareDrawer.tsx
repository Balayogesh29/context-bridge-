import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Database, Lock, X } from 'lucide-react';
import { PROVIDER_ORDER } from '../data/mockData';
import {
  ChatThread,
  MemoryItem,
  ProviderConfig,
  ProviderId,
} from '../types';
import { ProviderBadge } from './ProviderBadge';

interface ChatCompareDrawerProps {
  open: boolean;
  suspendEscape?: boolean;
  thread: ChatThread;
  providers: Record<ProviderId, ProviderConfig>;
  attachedMemories: MemoryItem[];
  selectedProviders: ProviderId[];
  onChangeSelectedProviders: React.Dispatch<
    React.SetStateAction<ProviderId[]>
  >;
  onClose: () => void;
  onOpenAddKey: (providerId: ProviderId) => void;
  onStartComparison: (payload: {
    selectedIds: ProviderId[];
    question: string;
    includeContext: boolean;
  }) => void;
}

function hasUsableKey(provider: ProviderConfig): boolean {
  if (!provider.requiresKey) return true;
  return Boolean(provider.apiKey.trim()) && provider.status !== 'add-key';
}

export const ChatCompareDrawer: React.FC<ChatCompareDrawerProps> = ({
  open,
  suspendEscape = false,
  thread,
  providers,
  attachedMemories,
  selectedProviders,
  onChangeSelectedProviders,
  onClose,
  onOpenAddKey,
  onStartComparison,
}) => {
  const currentProvider = providers[thread.activeProviderId];
  const otherProviderIds = useMemo(
    () => PROVIDER_ORDER.filter((id) => id !== thread.activeProviderId),
    [thread.activeProviderId]
  );

  const lastUserMessage = useMemo(() => {
    const found = [...thread.messages]
      .reverse()
      .find((m) => m.type === 'user');
    return found?.content ?? '';
  }, [thread.messages]);

  const [question, setQuestion] = useState('');
  const [includeContext, setIncludeContext] = useState(true);

  const panelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  // Reset Step 1 state whenever the drawer opens or thread changes
  useEffect(() => {
    if (!open) return;
    setQuestion(lastUserMessage);
    setIncludeContext(true);

    const enabledOthers = otherProviderIds.filter((id) =>
      hasUsableKey(providers[id])
    );
    onChangeSelectedProviders(enabledOthers.slice(0, 2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, thread.id]);

  // Move focus into the panel when it opens
  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  // If a provider loses its key while open, remove it from selection
  useEffect(() => {
    onChangeSelectedProviders((prev) =>
      prev.filter((id) => hasUsableKey(providers[id]))
    );
  }, [providers, onChangeSelectedProviders]);

  // Close with Esc key and trap Tab focus inside drawer while open
  useEffect(() => {
    if (!open || suspendEscape) return;
    const handleKeyDown = (e: KeyboardEvent) => {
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
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, suspendEscape, onClose]);

  if (!open) return null;

  const enabledOtherIds = otherProviderIds.filter((id) =>
    hasUsableKey(providers[id])
  );

  const toggleProvider = (id: ProviderId) => {
    if (!hasUsableKey(providers[id])) return;
    onChangeSelectedProviders((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  };

  const handleSelectAll = () => {
    onChangeSelectedProviders(enabledOtherIds.slice(0, 5));
  };

  const handleClear = () => {
    onChangeSelectedProviders([]);
  };

  const handleCompare = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedProviders.length === 0) return;
    const effectiveQuestion =
      question.trim() || lastUserMessage || 'Compare models on this topic';

    onStartComparison({
      selectedIds: selectedProviders,
      question: effectiveQuestion,
      includeContext,
    });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 md:p-0 md:justify-end md:items-stretch bg-black/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="w-full max-w-lg md:w-[460px] md:max-w-[92vw] max-h-[92vh] md:max-h-none md:h-full rounded-2xl md:rounded-none md:rounded-l-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] md:border-y-0 md:border-r-0 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <h2
            id="compare-drawer-title"
            className="text-base font-semibold text-[var(--text-primary)] truncate"
          >
            Compare with other models
          </h2>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close compare panel"
            className="w-11 h-11 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleCompare}
          className="flex-1 min-h-0 flex flex-col"
        >
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* Locked Current Model Row */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Current model
              </div>
              <div className="px-3.5 py-3 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <ProviderBadge provider={currentProvider} size="md" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {currentProvider.id === 'ollama'
                        ? 'Ollama (local)'
                        : currentProvider.name}
                    </div>
                    <div className="text-xs font-mono text-[var(--text-muted)] truncate">
                      {currentProvider.selectedModel ||
                        currentProvider.availableModels[0]}
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-secondary)] shrink-0 whitespace-nowrap">
                  <Lock className="w-3 h-3 text-[var(--text-muted)]" />
                  <span>Current model</span>
                </span>
              </div>
            </div>

            {/* Selectable Other Providers */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                  {selectedProviders.length} selected
                </div>
                <div className="flex items-center gap-1 text-xs font-medium">
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className="min-h-[44px] px-2.5 rounded-lg text-[var(--accent-primary)] hover:underline cursor-pointer"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    className="min-h-[44px] px-2.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {otherProviderIds.map((id) => {
                  const provider = providers[id];
                  const enabled = hasUsableKey(provider);
                  const checked = selectedProviders.includes(id);
                  const displayName =
                    id === 'ollama' ? 'Ollama (local)' : provider.name;
                  const displayModel =
                    provider.selectedModel ||
                    provider.availableModels[0] ||
                    'Select model in settings';

                  if (!enabled) {
                    return (
                      <div
                        key={id}
                        className="px-3.5 py-2.5 min-h-[56px] rounded-xl border bg-[var(--bg-surface-alt)]/45 border-[var(--border-subtle)] flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0 opacity-75">
                          <ProviderBadge provider={provider} size="md" />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                              {displayName}
                            </div>
                            <div className="text-xs font-mono text-[var(--text-muted)] truncate">
                              {displayModel}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenAddKey(id)}
                          aria-label={`Add key for ${displayName}`}
                          className="min-h-[44px] px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] text-xs font-semibold text-[var(--accent-primary)] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Add key
                        </button>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={id}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => toggleProvider(id)}
                      className={`w-full text-left px-3.5 py-2.5 min-h-[56px] rounded-xl border flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        checked
                          ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)]/50'
                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ProviderBadge provider={provider} size="md" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                            {displayName}
                          </div>
                          <div className="text-xs font-mono text-[var(--text-muted)] truncate">
                            {displayModel}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                            : 'bg-[var(--bg-input)] border-[var(--border-strong)]'
                        }`}
                        aria-hidden="true"
                      >
                        {checked && (
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Editable Question Box */}
            <div className="space-y-1.5">
              <label
                htmlFor="compare-question-input"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Question to compare
              </label>
              <textarea
                id="compare-question-input"
                rows={3}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Type or edit the question to send..."
                className="w-full resize-none rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] transition-colors"
              />
            </div>

            {/* Include chat history and shared memory toggle */}
            <div className="rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  Include chat history and shared memory
                </div>
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] tabular-nums">
                  <Database className="w-3 h-3 text-[var(--accent-primary)]" />
                  <span>Memory: {attachedMemories.length} attached</span>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={includeContext}
                aria-label="Include chat history and shared memory"
                onClick={() => setIncludeContext((prev) => !prev)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-end cursor-pointer shrink-0"
              >
                <span
                  className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                    includeContext
                      ? 'bg-[var(--accent-primary)]'
                      : 'bg-[var(--border-strong)]'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                      includeContext ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>

          {/* Footer CTA */}
          <div className="px-5 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
            <button
              type="submit"
              disabled={selectedProviders.length === 0 || !question.trim()}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-sm font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 text-[var(--accent-primary-fg)] transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              Compare {selectedProviders.length}{' '}
              {selectedProviders.length === 1 ? 'model' : 'models'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
