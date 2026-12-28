import React, { useState } from 'react';
import { AlertCircle, ArrowUp, Check, Paperclip, RefreshCw } from 'lucide-react';
import {
  DashboardAnswer,
  PROVIDER_ORDER,
  ProviderConfig,
  ProviderId,
} from '../types';
import { ProviderBadge } from './ProviderBadge';

interface DashboardViewProps {
  prompt: string;
  onPromptChange: (val: string) => void;
  answers: DashboardAnswer[];
  providers: Record<ProviderId, ProviderConfig>;
  attachedMemoriesCount: number;
  onAskAll: (promptText: string, selectedProviders: ProviderId[]) => void;
  onRetryAnswer: (providerId: ProviderId) => void;
  onSelectAndContinue: (answer: DashboardAnswer) => void;
  onOpenMemoryView: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  prompt,
  onPromptChange,
  answers,
  providers,
  attachedMemoriesCount,
  onAskAll,
  onRetryAnswer,
  onSelectAndContinue,
  onOpenMemoryView,
}) => {
  const [selectedProviders, setSelectedProviders] = useState<ProviderId[]>([
    ...PROVIDER_ORDER,
  ]);
  const [attachedNote, setAttachedNote] = useState<string | null>(null);

  const toggleProvider = (id: ProviderId) => {
    setSelectedProviders((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== id);
      }
      return [...prev, id];
    });
  };

  const visibleAnswers = answers.filter((a) =>
    selectedProviders.includes(a.providerId)
  );
  const finishedCount = visibleAnswers.filter(
    (a) => a.status === 'Done'
  ).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    onAskAll(prompt.trim(), selectedProviders);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Hero heading */}
      <div className="text-center max-w-2xl mx-auto space-y-1.5">
        <h1 className="text-2xl sm:text-[32px] font-bold tracking-tight text-[var(--text-primary)] [text-wrap:balance]">
          Ask once, hear from every model
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          One question goes to all six. Pick the answer you like and keep
          chatting with that model.
        </p>
      </div>

      {/* Top Chatbox */}
      <form
        onSubmit={handleSubmit}
        className="max-w-3xl mx-auto rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 sm:p-5 space-y-4"
      >
        <textarea
          value={prompt}
          onChange={(e) => onPromptChange(e.target.value)}
          rows={2}
          placeholder="Ask one question across all selected models..."
          aria-label="Prompt for all selected models"
          className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />

        {attachedNote && (
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
            <span className="truncate">{attachedNote}</span>
            <button
              type="button"
              onClick={() => setAttachedNote(null)}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] font-medium cursor-pointer"
            >
              Remove
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setAttachedNote((prev) =>
                  prev ? null : 'Context snippet: local_sqlite_schema.sql (1.8 KB)'
                )
              }
              title="Attach local context snippet"
              aria-label="Attach local context snippet"
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                attachedNote
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-fg)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Paperclip className="w-4 h-4" />
            </button>

            {PROVIDER_ORDER.map((id) => {
              const p = providers[id];
              const active = selectedProviders.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleProvider(id)}
                  aria-pressed={active}
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-[var(--border-strong)] bg-[var(--bg-surface-alt)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 rounded flex items-center justify-center transition-colors ${
                      active ? 'text-white' : 'border border-[var(--border-strong)]'
                    }`}
                    style={
                      active ? { backgroundColor: p.dotColor } : undefined
                    }
                    aria-hidden="true"
                  >
                    {active && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </span>
                  <span>{p.name}</span>
                </button>
              );
            })}
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-primary-fg)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Ask all {selectedProviders.length}</span>
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>

      {/* Answers header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Answers
          </h2>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {finishedCount} of {visibleAnswers.length} finished
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenMemoryView}
          className="px-3 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer tabular-nums"
        >
          Shared memory attached: {attachedMemoriesCount} items
        </button>
      </div>

      {/* 6 Answer Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {visibleAnswers.map((answer) => {
          const provider = providers[answer.providerId];
          const isWriting = answer.status === 'Writing';
          const isError = answer.status === 'error';
          return (
            <article
              key={answer.providerId}
              className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 flex flex-col justify-between gap-4 hover:border-[var(--border-strong)] transition-colors"
            >
              <div className="space-y-3.5">
                {/* Card Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProviderBadge provider={provider} size="md" />
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)] leading-tight">
                        {provider.name}
                      </h3>
                      <div className="text-xs font-mono text-[var(--text-muted)] truncate">
                        {answer.model}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-md border shrink-0 ${
                      isError
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                        : isWriting
                          ? 'border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--accent-soft-fg)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {isError ? 'Error' : answer.status}
                  </span>
                </div>

                {/* Response Text or Error */}
                {isError ? (
                  <div className="rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] p-3.5 flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{answer.errorMessage || 'Request failed.'}</span>
                  </div>
                ) : (
                  <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                    {answer.content}
                  </p>
                )}
              </div>

              {/* Card Footer */}
              <div className="flex items-center justify-between gap-3 pt-1">
                {isError ? (
                  <button
                    type="button"
                    onClick={() => onRetryAnswer(answer.providerId)}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] hover:border-[var(--accent-primary)] text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelectAndContinue(answer)}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-primary-fg)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Select &amp; continue
                  </button>
                )}
                <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                  {answer.latencyLabel}
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
