import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Copy, RefreshCw, Shield } from 'lucide-react';
import {
  ComparisonAnswer,
  MemoryItem,
  ProviderConfig,
  ProviderId,
} from '../types';
import { ProviderBadge } from './ProviderBadge';

interface ComparisonViewProps {
  prompt: string;
  onPromptChange: (val: string) => void;
  answers: ComparisonAnswer[];
  providers: Record<ProviderId, ProviderConfig>;
  memories: MemoryItem[];
  onRunComparison: (promptText: string, selected: ProviderId[]) => void;
  onRetryAnswer: (providerId: ProviderId) => void;
  onSelectAndContinue: (answer: ComparisonAnswer) => void;
}

export const ComparisonView: React.FC<ComparisonViewProps> = ({
  prompt,
  onPromptChange,
  answers,
  providers,
  memories,
  onRunComparison,
  onRetryAnswer,
  onSelectAndContinue,
}) => {
  const [selectedModels, setSelectedModels] = useState<ProviderId[]>([
    'groq',
    'gemini',
    'ollama',
  ]);
  const [showImpact, setShowImpact] = useState(false);
  const [copiedId, setCopiedId] = useState<ProviderId | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const toggleModel = (id: ProviderId) => {
    setSelectedModels((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== id);
      }
      return [...prev, id];
    });
  };

  const handleCopy = (id: ProviderId, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedId((current) => (current === id ? null : current));
    }, 1500);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    onRunComparison(prompt.trim(), selectedModels);
  };

  const comparisonOrder: ProviderId[] = [
    'groq',
    'gemini',
    'ollama',
    'mistral',
    'openrouter',
    'nvidia',
  ];

  const visibleAnswers = selectedModels
    .map((id) => answers.find((a) => a.providerId === id))
    .filter((item): item is ComparisonAnswer => Boolean(item));

  const attachedMemories = memories.filter((m) => m.attached);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5">
      {/* Page Title */}
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[var(--text-primary)] [text-wrap:balance]">
          Ask once, compare side by side
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          One prompt goes to every model you pick, each with the same approved
          memory.
        </p>
      </div>

      {/* Prompt Box */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 sm:p-5 space-y-4"
      >
        <div className="text-[11px] font-semibold tracking-wider uppercase text-[var(--text-muted)]">
          Your prompt
        </div>

        <textarea
          value={prompt}
          onChange={(e) => onPromptChange(e.target.value)}
          rows={2}
          aria-label="Comparison prompt"
          className="w-full resize-none rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] transition-colors"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[var(--text-muted)] mr-1">
              Compare
            </span>
            {comparisonOrder.map((id) => {
              const p = providers[id];
              const isSelected = selectedModels.includes(id);
              const label = id === 'ollama' ? 'Ollama (local)' : p.name;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleModel(id)}
                  aria-pressed={isSelected}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-2 border transition-colors cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)]/50 text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface-alt)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: p.dotColor }}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-primary-fg)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Compare {selectedModels.length}{' '}
            {selectedModels.length === 1 ? 'model' : 'models'}
          </button>
        </div>
      </form>

      {/* Shared memory attached bar */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] mr-1">
              <Shield className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Shared memory attached</span>
            </span>
            {attachedMemories.map((mem) => (
              <span
                key={mem.id}
                className="px-2.5 py-1 rounded-full bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]"
              >
                {mem.text}
              </span>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowImpact((prev) => !prev)}
            className="text-xs font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer whitespace-nowrap"
          >
            {showImpact ? 'Hide memory impact' : 'See memory impact'}
          </button>
        </div>

        {showImpact && (
          <div className="pt-2 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            {attachedMemories.map((mem) => (
              <div
                key={mem.id}
                className="p-2.5 rounded-xl bg-[var(--bg-surface-alt)] space-y-1"
              >
                <div className="font-semibold text-[var(--text-primary)]">
                  {mem.label}
                </div>
                <div className="text-[var(--text-secondary)]">
                  {mem.privacyLevel === 'local-only'
                    ? 'Sent only to Ollama (local). Blocked from Cloud models.'
                    : 'Approved for both Cloud and Local models.'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Side by side answers */}
      <div
        className={`grid gap-4 ${
          visibleAnswers.length === 1
            ? 'grid-cols-1 max-w-2xl'
            : visibleAnswers.length === 2
              ? 'grid-cols-1 lg:grid-cols-2'
              : 'grid-cols-1 lg:grid-cols-3'
        }`}
      >
        {visibleAnswers.map((answer) => {
          const provider = providers[answer.providerId];
          const isCopied = copiedId === answer.providerId;
          const isError = answer.status === 'error';
          return (
            <article
              key={answer.providerId}
              className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 flex flex-col justify-between gap-5"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProviderBadge provider={provider} size="md" />
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                        {provider.name}
                      </h2>
                      <div className="text-xs font-mono text-[var(--text-muted)] truncate">
                        {answer.model}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border whitespace-nowrap shrink-0 ${
                      isError
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                        : 'bg-[var(--bg-surface-alt)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {isError ? 'Error' : answer.tierLabel}
                  </span>
                </div>

                {isError ? (
                  <div className="rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] p-3.5 flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{answer.errorMessage || 'Comparison failed.'}</span>
                  </div>
                ) : (
                  <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                    {answer.content}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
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
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectAndContinue(answer)}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-primary-fg)] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Select &amp; continue
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(answer.providerId, answer.content)}
                      className="px-3 py-2 rounded-xl text-xs font-medium bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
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
