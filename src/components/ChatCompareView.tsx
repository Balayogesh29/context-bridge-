import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  Loader2,
  Plus,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import { hasUsableKey } from '../api';
import {
  CompareRound,
  MemoryItem,
  PROVIDER_ORDER,
  ProviderConfig,
  ProviderId,
} from '../types';
import { ProviderBadge } from './ProviderBadge';

interface ChatCompareViewProps {
  activeProviderId: ProviderId;
  comparisonModels: ProviderId[];
  rounds: CompareRound[];
  activeRoundIndex: number;
  isAnyModelRunning: boolean;
  composerText: string;
  includeContext: boolean;
  providers: Record<ProviderId, ProviderConfig>;
  attachedMemories: MemoryItem[];
  onComposerTextChange: (val: string) => void;
  onToggleIncludeContext: () => void;
  onSendNewRound: (promptText: string) => void;
  onStopRunning: () => void;
  onSelectRoundIndex: (index: number) => void;
  onRemoveModel: (providerId: ProviderId) => void;
  onAddModel: (providerId: ProviderId) => void;
  onOpenAddKey: (providerId: ProviderId) => void;
  onRetryColumn: (roundIndex: number, providerId: ProviderId) => void;
  onBackToChat: () => void;
  onSelectAndContinue: (providerId: ProviderId) => void;
}

export const ChatCompareView: React.FC<ChatCompareViewProps> = ({
  activeProviderId,
  comparisonModels,
  rounds,
  activeRoundIndex,
  isAnyModelRunning,
  composerText,
  includeContext,
  providers,
  attachedMemories,
  onComposerTextChange,
  onToggleIncludeContext,
  onSendNewRound,
  onStopRunning,
  onSelectRoundIndex,
  onRemoveModel,
  onAddModel,
  onOpenAddKey,
  onRetryColumn,
  onBackToChat,
  onSelectAndContinue,
}) => {
  const [copiedId, setCopiedId] = useState<ProviderId | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);
  const addMenuButtonRef = useRef<HTMLButtonElement>(null);
  const addMenuListRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const currentRound = rounds[activeRoundIndex] ?? rounds[rounds.length - 1];
  const isEarlierRound = activeRoundIndex < rounds.length - 1;

  // Focus textarea when comparison view first opens
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // Close "+ Add model" menu on outside click or Escape, and support arrow keys
  useEffect(() => {
    if (!addMenuOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (
        addMenuRef.current &&
        !addMenuRef.current.contains(e.target as Node)
      ) {
        setAddMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setAddMenuOpen(false);
        addMenuButtonRef.current?.focus();
        return;
      }
      if (!addMenuListRef.current) return;
      const items = Array.from(
        addMenuListRef.current.querySelectorAll<HTMLButtonElement>(
          '[role="menuitem"]'
        )
      );
      if (items.length === 0) return;
      const currentIdx = items.indexOf(
        document.activeElement as HTMLButtonElement
      );
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
        items[nextIdx].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx =
          currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
        items[prevIdx].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1].focus();
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    const raf = window.requestAnimationFrame(() => {
      addMenuListRef.current
        ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
        ?.focus();
    });
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [addMenuOpen]);

  const handleSubmitPrompt = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = composerText.trim();
    if (!trimmed || isAnyModelRunning) return;
    onSendNewRound(trimmed);
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handleTextareaKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>
  ) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmitPrompt();
    }
  };

  const handleCopy = (providerId: ProviderId, text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(providerId);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedId((prev) => (prev === providerId ? null : prev));
    }, 1500);
  };

  const availableToAdd = PROVIDER_ORDER.filter(
    (id) => !comparisonModels.includes(id)
  );

  // Determine columns to show for the active round
  const columnIds: ProviderId[] = currentRound
    ? Array.from(
        new Set([
          ...comparisonModels.filter((id) => Boolean(currentRound.results[id])),
          ...(Object.keys(currentRound.results) as ProviderId[]).filter(
            (id) =>
              comparisonModels.includes(id) || isEarlierRound
          ),
        ])
      )
    : [];

  return (
    <div className="px-4 sm:px-6 lg:px-8 pb-6 space-y-4">
      {/* Sticky Top Header + Prompt Chatbox */}
      <div className="sticky top-0 z-20 bg-[var(--bg-canvas)] pt-4 pb-3 space-y-3 border-b border-[var(--border-subtle)]">
        {/* Back to chat header row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToChat}
              className="px-3.5 min-h-[44px] py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to chat</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                  {currentRound?.prompt || 'Model comparison'}
                </h1>
                <span className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-soft-fg)] text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0">
                  Round {activeRoundIndex + 1}
                </span>
              </div>
              <div className="text-xs text-[var(--text-muted)] tabular-nums">
                Comparing {columnIds.length} models side by side
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Top Prompt Chatbox */}
        <form
          onSubmit={handleSubmitPrompt}
          className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus-within:border-[var(--border-strong)] p-3.5 space-y-3 transition-colors"
        >
          <div className="flex items-end gap-3">
            <textarea
              ref={textareaRef}
              rows={2}
              value={composerText}
              onChange={(e) => onComposerTextChange(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              placeholder="Ask all selected models..."
              aria-label="Ask all selected models"
              className="flex-1 resize-none bg-transparent text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none min-h-[44px]"
            />

            {isAnyModelRunning ? (
              <button
                type="button"
                onClick={onStopRunning}
                aria-label="Stop running answers"
                title="Stop"
                className="w-11 h-11 rounded-full flex items-center justify-center bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] hover:border-[var(--accent-primary)] text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!composerText.trim()}
                aria-label="Send prompt to all selected models"
                title="Send"
                className="w-11 h-11 rounded-full flex items-center justify-center bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 text-[var(--accent-primary-fg)] transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Comparing chips + Add model + History & Memory toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)] mr-0.5">
                Comparing
              </span>

              {comparisonModels.map((id) => {
                const provider = providers[id];
                const canRemove = comparisonModels.length > 2;
                const displayName =
                  id === 'ollama' ? 'Ollama (local)' : provider.name;
                return (
                  <div
                    key={id}
                    className="inline-flex items-center gap-1.5 pl-2 pr-1 min-h-[44px] rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
                  >
                    <ProviderBadge provider={provider} size="sm" />
                    <span className="whitespace-nowrap">{displayName}</span>
                    <button
                      type="button"
                      disabled={!canRemove}
                      onClick={() => onRemoveModel(id)}
                      aria-label={`Remove ${displayName} from comparison`}
                      title={
                        canRemove
                          ? `Remove ${displayName}`
                          : 'Keep at least 2 models'
                      }
                      className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}

              {/* + Add model chip & menu */}
              {availableToAdd.length > 0 && (
                <div className="relative" ref={addMenuRef}>
                  <button
                    ref={addMenuButtonRef}
                    type="button"
                    onClick={() => setAddMenuOpen((prev) => !prev)}
                    aria-expanded={addMenuOpen}
                    aria-haspopup="menu"
                    className="px-3 min-h-[44px] rounded-xl border border-dashed border-[var(--border-strong)] hover:border-[var(--accent-primary)] bg-transparent text-xs font-semibold text-[var(--accent-primary)] flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add model</span>
                  </button>

                  {addMenuOpen && (
                    <div
                      ref={addMenuListRef}
                      role="menu"
                      aria-label="Add model to comparison"
                      className="absolute left-0 top-full mt-2 w-64 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-xl py-1.5 z-30"
                    >
                      {availableToAdd.map((id) => {
                        const p = providers[id];
                        const enabled = hasUsableKey(p);
                        const label = id === 'ollama' ? 'Ollama (local)' : p.name;
                        return (
                          <div key={id} role="none">
                            {enabled ? (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setAddMenuOpen(false);
                                  onAddModel(id);
                                }}
                                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] cursor-pointer transition-colors"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <ProviderBadge provider={p} size="sm" />
                                  <span className="truncate">{label}</span>
                                </span>
                                <span className="text-[11px] font-mono text-[var(--text-muted)] truncate max-w-[90px]">
                                  {p.selectedModel || p.availableModels[0]}
                                </span>
                              </button>
                            ) : (
                              <div className="w-full min-h-[44px] px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
                                <span className="flex items-center gap-2 min-w-0 opacity-60">
                                  <ProviderBadge provider={p} size="sm" />
                                  <span className="truncate text-[var(--text-secondary)]">
                                    {label}
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setAddMenuOpen(false);
                                    onOpenAddKey(id);
                                  }}
                                  className="min-h-[36px] px-2.5 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] text-[11px] font-semibold text-[var(--accent-primary)] cursor-pointer whitespace-nowrap"
                                >
                                  Add key
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* History + Memory toggle chip */}
            <button
              type="button"
              aria-pressed={includeContext}
              onClick={onToggleIncludeContext}
              className={`px-3 min-h-[44px] rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
                includeContext
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)]/40 text-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface-alt)] border-[var(--border-subtle)] text-[var(--text-muted)]'
              }`}
            >
              <Database className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <span>
                {includeContext
                  ? `History + Memory: ${attachedMemories.length} attached`
                  : 'History + Memory: off'}
              </span>
            </button>
          </div>
        </form>
      </div>

      {/* Round Switcher Row above columns */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-0.5">
            <button
              type="button"
              disabled={activeRoundIndex <= 0}
              onClick={() => onSelectRoundIndex(activeRoundIndex - 1)}
              aria-label="Previous round"
              className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-xs font-semibold text-[var(--text-primary)] tabular-nums whitespace-nowrap">
              Round {activeRoundIndex + 1} of {rounds.length}
            </span>
            <button
              type="button"
              disabled={activeRoundIndex >= rounds.length - 1}
              onClick={() => onSelectRoundIndex(activeRoundIndex + 1)}
              aria-label="Next round"
              className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {isEarlierRound && (
            <span className="text-xs text-[var(--text-muted)]">
              Earlier round (read-only)
            </span>
          )}
        </div>

        <span className="text-xs text-[var(--text-muted)] tabular-nums">
          {currentRound?.includeContext
            ? `Context: History + ${attachedMemories.length} memories`
            : 'Context: Prompt only'}
        </span>
      </div>

      {/* Side-by-side columns */}
      <div className="overflow-x-auto pb-2">
        <div className="grid grid-cols-1 md:grid-flow-col md:auto-cols-[minmax(300px,1fr)] gap-4 items-stretch">
          {columnIds.map((providerId) => {
            const col = currentRound?.results[providerId];
            if (!col) return null;

            const provider = providers[col.providerId];
            const isCopied = copiedId === col.providerId;
            const isCurrentChatModel = col.providerId === activeProviderId;
            const isOllamaWriting =
              col.providerId === 'ollama' && col.status === 'streaming';
            const canSelect =
              col.status === 'done' ||
              (col.status === 'streaming' && col.text.length > 0);

            return (
              <section
                key={col.providerId}
                aria-label={`${provider.name} comparison response`}
                className={`rounded-2xl bg-[var(--bg-surface)] border p-5 flex flex-col justify-between gap-4 min-h-[280px] ${
                  isCurrentChatModel
                    ? 'border-[var(--border-strong)]'
                    : 'border-[var(--border-subtle)]'
                }`}
              >
                <div className="space-y-4">
                  {/* Column Header */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ProviderBadge provider={provider} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                            {provider.id === 'ollama'
                              ? 'Ollama (local)'
                              : provider.name}
                          </h2>
                          {isCurrentChatModel && (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-soft-fg)] text-[10px] font-semibold shrink-0">
                              Current
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-[var(--text-muted)] truncate">
                          {col.model}
                        </div>
                      </div>
                    </div>

                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-[var(--text-secondary)] whitespace-nowrap shrink-0">
                      {provider.isLocal ? 'Local' : 'Cloud'}
                    </span>
                  </div>

                  {/* Column Status Indicator */}
                  <div className="flex items-center justify-between text-xs">
                    {col.status === 'loading' && (
                      <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-primary)]" />
                        <span>Loading...</span>
                      </span>
                    )}

                    {col.status === 'streaming' && (
                      <span className="inline-flex items-center gap-1.5 text-[var(--accent-primary)] font-medium">
                        <span
                          className="w-2 h-2 rounded-full bg-[var(--accent-primary)] animate-pulse"
                          aria-hidden="true"
                        />
                        <span>
                          {isOllamaWriting ? 'Writing...' : 'Streaming...'}
                        </span>
                      </span>
                    )}

                    {col.status === 'done' && (
                      <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: 'var(--mint-dot)' }}
                          aria-hidden="true"
                        />
                        <span>Done</span>
                      </span>
                    )}

                    {col.status === 'error' && (
                      <span className="inline-flex items-center gap-1.5 text-rose-400 font-medium">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>Error</span>
                      </span>
                    )}
                  </div>

                  {/* Body Content */}
                  {col.status === 'loading' && (
                    <div
                      className="space-y-2.5 pt-1"
                      aria-label="Loading response"
                    >
                      <div className="h-3.5 rounded bg-[var(--bg-surface-alt)] w-11/12 animate-pulse" />
                      <div className="h-3.5 rounded bg-[var(--bg-surface-alt)] w-full animate-pulse" />
                      <div className="h-3.5 rounded bg-[var(--bg-surface-alt)] w-4/5 animate-pulse" />
                    </div>
                  )}

                  {col.status === 'error' && (
                    <div className="rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] p-4 space-y-3">
                      <p className="text-sm text-[var(--text-primary)]">
                        {col.errorMessage || 'Rate limit reached'}
                      </p>
                      {!isEarlierRound && (
                        <button
                          type="button"
                          onClick={() =>
                            onRetryColumn(activeRoundIndex, col.providerId)
                          }
                          className="px-3.5 min-h-[44px] py-2 rounded-xl text-xs font-semibold bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:border-[var(--accent-primary)] text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  )}

                  {(col.status === 'streaming' || col.status === 'done') && (
                    <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                      {col.text}
                    </p>
                  )}
                </div>

                {/* Column Footer */}
                <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    disabled={!canSelect}
                    onClick={() => onSelectAndContinue(col.providerId)}
                    className="flex-1 px-3.5 min-h-[44px] py-2 rounded-xl text-xs font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 text-[var(--accent-primary-fg)] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    Select &amp; continue
                  </button>

                  <button
                    type="button"
                    disabled={!col.text}
                    onClick={() => handleCopy(col.providerId, col.text)}
                    aria-label={`Copy response from ${provider.name}`}
                    className="px-3.5 min-h-[44px] py-2 rounded-xl text-xs font-medium bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] disabled:opacity-45 text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[var(--mint-dot)]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};
