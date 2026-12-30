import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Shield, X } from 'lucide-react';
import {
  ApiTestStatus,
  PROVIDER_ORDER,
  ProviderConfig,
  ProviderId,
} from '../types';
import { ProviderBadge } from './ProviderBadge';

interface ApiKeyDialogProps {
  open: boolean;
  initialProviderId?: ProviderId;
  providers: Record<ProviderId, ProviderConfig>;
  onClose: () => void;
  onUpdateProvider: (
    id: ProviderId,
    patch: Partial<ProviderConfig> & { apiKey?: string }
  ) => Promise<Partial<ProviderConfig> | null>;
  onLoadModels: (id: ProviderId) => Promise<{ ok: boolean; error?: string }>;
  onTestProvider: (
    id: ProviderId
  ) => Promise<{ status: ApiTestStatus; message?: string }>;
}

export const ApiKeyDialog: React.FC<ApiKeyDialogProps> = ({
  open,
  initialProviderId = 'nvidia',
  providers,
  onClose,
  onUpdateProvider,
  onLoadModels,
  onTestProvider,
}) => {
  const [selectedId, setSelectedId] = useState<ProviderId>(initialProviderId);
  const [draftKey, setDraftKey] = useState('');
  const [draftModel, setDraftModel] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setSelectedId(initialProviderId);
      const raf = window.requestAnimationFrame(() => {
        closeButtonRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(raf);
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [open, initialProviderId]);

  useEffect(() => {
    if (!open) return;
    setDraftKey('');
    setDraftModel(providers[selectedId].selectedModel);
    setShowKey(false);
    setFeedback(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, open]);

  useEffect(() => {
    const { selectedModel, availableModels } = providers[selectedId];
    if (!selectedModel) return;
    setDraftModel((prev) =>
      !prev || (availableModels.length > 0 && !availableModels.includes(prev))
        ? selectedModel
        : prev
    );
  }, [selectedId, providers]);

  useEffect(() => {
    if (!open) return;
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
  }, [open, onClose]);

  if (!open) return null;

  const activeProvider = providers[selectedId];

  const handleSave = async () => {
    setFeedback(null);
    try {
      if (!activeProvider.requiresKey) {
        await onUpdateProvider(selectedId, {
          selectedModel: draftModel,
          status: 'local',
        });
        setFeedback('Local model preference saved.');
        return;
      }
      const trimmed = draftKey.trim();
      if (trimmed) {
        await onUpdateProvider(selectedId, {
          apiKey: trimmed,
          selectedModel: draftModel,
        });
        setDraftKey('');
        setShowKey(false);
        setFeedback('Saved to Windows credential vault.');
      } else if (activeProvider.hasKey) {
        await onUpdateProvider(selectedId, {
          selectedModel: draftModel,
        });
        setFeedback('Model preference saved.');
      } else {
        await onUpdateProvider(selectedId, {
          apiKey: '',
          selectedModel: draftModel,
        });
        setFeedback('Key cleared from vault.');
      }
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Failed to save provider settings.'
      );
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    const result = await onTestProvider(selectedId);
    setTesting(false);
    if (result.message) {
      setFeedback(result.message);
      return;
    }
    switch (result.status) {
      case 'ok':
        setFeedback(`Connected to ${activeProvider.name} successfully.`);
        break;
      case 'missing-key':
        setFeedback('Add an API key before testing this provider.');
        break;
      case 'invalid-key':
        setFeedback('Invalid API key (401). Check your key and try again.');
        break;
      case 'rate-limit':
        setFeedback('Rate limit reached (429). Wait a moment and retry.');
        break;
      case 'network-timeout':
        setFeedback('Network error or request timed out.');
        break;
    }
  };

  const handleRemove = async () => {
    setDraftKey('');
    setFeedback(null);
    try {
      await onUpdateProvider(selectedId, {
        apiKey: '',
        status: activeProvider.requiresKey ? 'add-key' : 'local',
      });
      setFeedback('Removed key from Windows credential vault.');
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Failed to remove API key.'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-keys-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="w-full max-w-3xl rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4">
          <h2
            id="api-keys-dialog-title"
            className="text-lg font-semibold text-[var(--text-primary)]"
          >
            Settings: API keys
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close API keys dialog"
            className="w-8 h-8 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Two-column body */}
        <div className="grid grid-cols-1 md:grid-cols-[240px_1fr]">
          {/* Left Providers List */}
          <div className="p-4 border-b md:border-b-0 md:border-r border-[var(--border-subtle)] space-y-1.5">
            <div className="px-2 pb-1.5 text-[10px] font-semibold tracking-wider uppercase text-[var(--text-muted)]">
              Providers
            </div>
            {PROVIDER_ORDER.map((id) => {
              const p = providers[id];
              const isSelected = id === selectedId;
              const isReady = p.status !== 'add-key';
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedId(id)}
                  className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--accent-soft)] border border-[var(--border-strong)]'
                      : 'border border-transparent hover:bg-[var(--bg-surface-alt)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProviderBadge
                      provider={p}
                      size="sm"
                      variant="placeholder"
                    />
                    <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {id === 'ollama' ? 'Ollama (local)' : p.name}
                    </span>
                  </div>
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: isReady
                        ? 'var(--mint-dot)'
                        : 'var(--border-strong)',
                    }}
                    aria-label={isReady ? 'Configured' : 'No key'}
                  />
                </button>
              );
            })}
          </div>

          {/* Right Editor */}
          <div className="p-6 space-y-5">
            <div className="flex items-center gap-3">
              <ProviderBadge
                provider={activeProvider}
                size="lg"
                variant="placeholder"
              />
              <div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {activeProvider.name}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {activeProvider.modalSubtitle}
                </p>
              </div>
            </div>

            {/* API Key Field */}
            <div className="space-y-1.5">
              <label
                htmlFor="modal-api-key"
                className="block text-[10px] font-semibold tracking-wider uppercase text-[var(--text-muted)]"
              >
                API Key
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="modal-api-key"
                  type={
                    !activeProvider.requiresKey || showKey ? 'text' : 'password'
                  }
                  value={
                    activeProvider.requiresKey ? draftKey : 'No key needed'
                  }
                  readOnly={!activeProvider.requiresKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                  placeholder={
                    activeProvider.requiresKey
                      ? activeProvider.hasKey
                        ? 'Key saved in vault (enter new key to replace)'
                        : 'Enter API key'
                      : ''
                  }
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
                {activeProvider.requiresKey && (
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                  >
                    {showKey ? 'Hide' : 'Show'}
                  </button>
                )}
              </div>
            </div>

            {/* Vault Security Notice */}
            <div className="rounded-xl bg-[var(--accent-soft)]/70 border border-[var(--border-subtle)] px-3.5 py-3 flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
              <Shield className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
              <span>
                Saved in the Windows credential vault on this PC. It is never
                written to the memory database or shown in logs.
              </span>
            </div>

            {/* Model Field */}
            <div className="space-y-1.5">
              <label
                htmlFor="modal-model-select"
                className="block text-[10px] font-semibold tracking-wider uppercase text-[var(--text-muted)]"
              >
                Model
              </label>
              <div className="flex items-center gap-2">
                <select
                  id="modal-model-select"
                  value={draftModel}
                  onChange={(e) => setDraftModel(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer"
                >
                  {!draftModel && (
                    <option value="">Pick a model after loading</option>
                  )}
                  {activeProvider.availableModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={loadingModels}
                  onClick={async () => {
                    setLoadingModels(true);
                    setFeedback(null);
                    const res = await onLoadModels(selectedId);
                    setLoadingModels(false);
                    setFeedback(
                      res.ok
                        ? 'Model list refreshed from /models endpoint.'
                        : res.error || 'Failed to load models.'
                    );
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] disabled:opacity-60 text-xs font-medium text-[var(--text-primary)] cursor-pointer disabled:cursor-not-allowed whitespace-nowrap inline-flex items-center gap-1.5"
                >
                  {loadingModels && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>{loadingModels ? 'Loading...' : 'Load models'}</span>
                </button>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleSave}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-primary-fg)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Save key
                </button>
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                >
                  {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Test connection</span>
                </button>
              </div>

              {activeProvider.requiresKey && (
                <button
                  type="button"
                  onClick={handleRemove}
                  className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Remove key
                </button>
              )}
            </div>

            {feedback && (
              <div
                role="status"
                className="flex items-center gap-2 text-xs text-[var(--accent-primary)] font-medium"
              >
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{feedback}</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-alt)]/50 text-[11px] text-[var(--text-muted)]">
          Provider names and logos are trademarks of their owners. ContextBridge
          is not affiliated with or endorsed by them.
        </div>
      </div>
    </div>
  );
};
