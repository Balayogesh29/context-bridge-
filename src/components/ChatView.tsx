import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Loader2,
  Lock,
  Paperclip,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { ChatThread, ProviderConfig, ProviderId } from '../types';
import { ProviderBadge } from './ProviderBadge';

interface ChatViewProps {
  thread: ChatThread;
  providers: Record<ProviderId, ProviderConfig>;
  isSending?: boolean;
  sendError?: string | null;
  onSendMessage: (content: string) => Promise<boolean>;
  onRetrySend?: () => Promise<boolean>;
  onTogglePrivacyMode: () => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  thread,
  providers,
  isSending = false,
  sendError = null,
  onSendMessage,
  onRetrySend,
  onTogglePrivacyMode,
}) => {
  const [draft, setDraft] = useState('');
  const [attachedFile, setAttachedFile] = useState<string | null>(null);

  const activeProvider = providers[thread.activeProviderId];

  const submitDraft = async () => {
    const trimmed = draft.trim();
    if (isSending || !trimmed) return;
    const ok = await onSendMessage(trimmed);
    if (ok) {
      setDraft('');
      setAttachedFile(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitDraft();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitDraft();
    }
  };

  const hasStreamingMessage = thread.messages.some(
    (m) => m.status === 'streaming'
  );

  return (
    <div className="h-full flex flex-col max-w-4xl mx-auto px-4 sm:px-6">
      {/* Scrollable conversation thread */}
      <div className="flex-1 overflow-y-auto py-6 space-y-6">
        {thread.messages.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <div className="inline-flex items-center justify-center">
              <ProviderBadge provider={activeProvider} size="lg" />
            </div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              Start chatting with {activeProvider.name}
            </h2>
            <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
              Approved local memories are carried across models automatically.
              Switch models anytime from the top-left selector.
            </p>
          </div>
        ) : (
          thread.messages.map((msg) => {
            if (msg.type === 'switch-notice') {
              return (
                <div
                  key={msg.id}
                  className="flex items-center gap-4 py-1"
                  role="status"
                >
                  <div className="h-px flex-1 bg-[var(--border-subtle)]" />
                  <div className="px-4 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                    {msg.content}
                  </div>
                  <div className="h-px flex-1 bg-[var(--border-subtle)]" />
                </div>
              );
            }

            if (msg.type === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-xl px-4 py-3 rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-strong)]/40 text-sm leading-relaxed text-[var(--text-primary)]">
                    {msg.content}
                  </div>
                </div>
              );
            }

            const msgProvider =
              providers[msg.providerId ?? thread.activeProviderId];
            return (
              <div key={msg.id} className="flex items-start gap-3.5">
                <ProviderBadge provider={msgProvider} size="md" />
                <div className="flex-1 min-w-0 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {msgProvider.name}
                    </span>
                    <span className="text-xs font-mono text-[var(--text-muted)]">
                      {msg.model || msgProvider.selectedModel}
                    </span>
                    {msg.status === 'streaming' && (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[var(--accent-primary)] font-medium">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{msg.content ? 'Streaming...' : 'Writing...'}</span>
                      </span>
                    )}
                    {msg.pickedFromDashboard && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                        Picked from dashboard
                      </span>
                    )}
                  </div>

                  {msg.status === 'streaming' && !msg.content ? (
                    <div className="space-y-2 max-w-md">
                      <div className="h-3 rounded bg-[var(--bg-surface-alt)] w-4/5 animate-pulse" />
                      <div className="h-3 rounded bg-[var(--bg-surface-alt)] w-3/5 animate-pulse" />
                    </div>
                  ) : (
                    <p className="text-[14.5px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
                      {msg.content}
                    </p>
                  )}

                  {msg.schemaRows && msg.schemaRows.length > 0 && (
                    <div className="space-y-2 pt-0.5">
                      {msg.schemaRows.map((row) => (
                        <div
                          key={row.table}
                          className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs"
                        >
                          <span className="font-mono font-semibold text-[var(--accent-primary)]">
                            {row.table}
                          </span>
                          <span className="font-mono text-[var(--text-secondary)]">
                            {row.columns}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.usedMemories && msg.usedMemories.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
                      <span className="text-[var(--text-muted)] mr-1">
                        Used memory:
                      </span>
                      {msg.usedMemories.map((mem, idx) => (
                        <span
                          key={`${msg.id}-mem-${idx}`}
                          className="px-2.5 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                        >
                          {mem}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {isSending && !hasStreamingMessage && (
          <div className="flex items-start gap-3.5" role="status">
            <ProviderBadge provider={activeProvider} size="md" />
            <div className="flex-1 min-w-0 space-y-2 pt-0.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  {activeProvider.name}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs text-[var(--accent-primary)] font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Preparing...</span>
                </span>
              </div>
              <div className="space-y-2 max-w-md">
                <div className="h-3 rounded bg-[var(--bg-surface-alt)] w-4/5 animate-pulse" />
                <div className="h-3 rounded bg-[var(--bg-surface-alt)] w-3/5 animate-pulse" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Composer */}
      <div className="pb-5 pt-2 shrink-0 space-y-2.5">
        {sendError && (
          <div
            role="alert"
            className="rounded-xl bg-[var(--bg-surface)] border border-rose-500/40 px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2 text-[var(--text-primary)] min-w-0">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="break-words">{sendError}</span>
            </div>
            {onRetrySend && (
              <button
                type="button"
                disabled={isSending}
                onClick={() => {
                  void onRetrySend().then((ok) => {
                    if (ok) {
                      setDraft('');
                      setAttachedFile(null);
                    }
                  });
                }}
                className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] hover:border-[var(--accent-primary)] disabled:opacity-50 text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className={`rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus-within:border-[var(--border-strong)] p-3.5 space-y-3 transition-colors ${
            isSending ? 'opacity-70' : ''
          }`}
        >
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isSending}
            rows={2}
            placeholder={`Message ${activeProvider.name}, with shared memory`}
            aria-label={`Message ${activeProvider.name}`}
            className="w-full resize-none bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:cursor-not-allowed"
          />

          {attachedFile && (
            <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-[var(--bg-surface-alt)] text-xs text-[var(--text-secondary)]">
              <span>{attachedFile}</span>
              <button
                type="button"
                onClick={() => setAttachedFile(null)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Remove
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setAttachedFile((prev) =>
                    prev ? null : 'memory_export_draft.json (4.2 KB)'
                  )
                }
                aria-label="Attach file"
                title="Attach file"
                className="w-8 h-8 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                <Paperclip className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onTogglePrivacyMode}
                className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                {thread.privacyMode === 'local-only' ? (
                  <Lock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                )}
                <span>
                  Privacy:{' '}
                  {thread.privacyMode === 'local-only'
                    ? 'local only'
                    : 'cloud allowed'}
                </span>
              </button>
            </div>

            <button
              type="submit"
              disabled={isSending || !draft.trim()}
              aria-label="Send message"
              className="w-9 h-9 rounded-xl flex items-center justify-center bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 text-[var(--accent-primary-fg)] transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isSending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowUp className="w-4 h-4" />
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
