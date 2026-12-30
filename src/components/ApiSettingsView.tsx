import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import {
  ApiTestStatus,
  PROVIDER_ORDER,
  ProviderConfig,
  ProviderId,
} from '../types';
import { ProviderBadge } from './ProviderBadge';

interface ApiSettingsViewProps {
  providers: Record<ProviderId, ProviderConfig>;
  onUpdateProvider: (
    id: ProviderId,
    patch: Partial<ProviderConfig> & { apiKey?: string }
  ) => Promise<Partial<ProviderConfig> | null>;
  onLoadModels: (id: ProviderId) => Promise<{ ok: boolean; error?: string }>;
  onTestProvider: (
    id: ProviderId,
    overridePatch?: Partial<ProviderConfig>
  ) => Promise<{ status: ApiTestStatus; message?: string }>;
}

const TEST_STATUS_LABELS: Record<ApiTestStatus, string> = {
  ok: 'Reachable',
  'missing-key': 'Key needed',
  'invalid-key': 'Invalid key (401)',
  'rate-limit': 'Rate limit (429)',
  'network-timeout': 'Network / timeout',
};

export const ApiSettingsView: React.FC<ApiSettingsViewProps> = ({
  providers,
  onUpdateProvider,
  onLoadModels,
  onTestProvider,
}) => {
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [draftKeys, setDraftKeys] = useState<Partial<Record<ProviderId, string>>>(
    {}
  );
  const [loadingModelsId, setLoadingModelsId] = useState<ProviderId | null>(
    null
  );
  const [loadErrors, setLoadErrors] = useState<
    Partial<Record<ProviderId, string>>
  >({});
  const [testingId, setTestingId] = useState<ProviderId | null>(null);
  const [testResults, setTestResults] = useState<
    Partial<Record<ProviderId, ApiTestStatus>>
  >({});
  const [loadedBannerId, setLoadedBannerId] = useState<ProviderId | null>(null);
  const [savedKeyId, setSavedKeyId] = useState<ProviderId | null>(null);
  const loadTimerRef = useRef<number | null>(null);
  const testTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (loadTimerRef.current !== null) {
        window.clearTimeout(loadTimerRef.current);
      }
      if (testTimerRef.current !== null) {
        window.clearTimeout(testTimerRef.current);
      }
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const handleSaveKey = async (
    id: ProviderId
  ): Promise<Partial<ProviderConfig> | null> => {
    const val = draftKeys[id]?.trim();
    if (!val) return null;
    setLoadErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      const applied = await onUpdateProvider(id, { apiKey: val });
      if (!mountedRef.current) return applied;
      setDraftKeys((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setSavedKeyId(id);
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        setSavedKeyId((prev) => (prev === id ? null : prev));
      }, 1800);
      return applied;
    } catch (err) {
      if (mountedRef.current) {
        const msg =
          err instanceof Error ? err.message : 'Failed to save API key.';
        setLoadErrors((prev) => ({ ...prev, [id]: msg }));
      }
      return null;
    }
  };

  const handleLoadModels = async (id: ProviderId) => {
    setLoadingModelsId(id);
    setLoadErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    const res = await onLoadModels(id);
    if (!mountedRef.current) return;
    setLoadingModelsId(null);
    if (res.ok) {
      setLoadedBannerId(id);
      if (loadTimerRef.current !== null) {
        window.clearTimeout(loadTimerRef.current);
      }
      loadTimerRef.current = window.setTimeout(() => {
        setLoadedBannerId((prev) => (prev === id ? null : prev));
      }, 1800);
    } else if (res.error) {
      setLoadErrors((prev) => ({ ...prev, [id]: res.error }));
    }
  };

  const handleTest = async (id: ProviderId) => {
    setTestingId(id);
    setLoadErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    let overridePatch: Partial<ProviderConfig> | undefined;
    if (providers[id].requiresKey && draftKeys[id]?.trim()) {
      const applied = await handleSaveKey(id);
      if (applied) {
        overridePatch = applied;
      }
    }
    if (!mountedRef.current) return;
    const result = await onTestProvider(id, overridePatch);
    if (!mountedRef.current) return;
    setTestingId(null);
    setTestResults((prev) => ({ ...prev, [id]: result.status }));
    if (result.status !== 'ok' && result.message) {
      setLoadErrors((prev) => ({ ...prev, [id]: result.message! }));
    }
    if (testTimerRef.current !== null) {
      window.clearTimeout(testTimerRef.current);
    }
    testTimerRef.current = window.setTimeout(() => {
      setTestResults((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }, 2500);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* 6 Provider Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {PROVIDER_ORDER.map((id) => {
          const provider = providers[id];
          const isRevealed = Boolean(revealedKeys[id]);
          const isTesting = testingId === id;
          const testResult = testResults[id];

          const statusLabel =
            provider.status === 'local'
              ? 'Local'
              : provider.status === 'connected'
                ? 'Connected'
                : 'Add key';

          const modelPlaceholder =
            id === 'openrouter'
              ? 'Pick a :free model after loading'
              : id === 'nvidia'
                ? 'Pick a model after loading'
                : 'Press Load models to choose';

          return (
            <section
              key={id}
              className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-4">
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <ProviderBadge provider={provider} size="md" />
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-[var(--text-primary)] leading-tight">
                        {provider.name}
                      </h2>
                      <p className="text-xs text-[var(--text-muted)] truncate">
                        {provider.subtitle}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border shrink-0 whitespace-nowrap ${
                      provider.status === 'add-key'
                        ? 'border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--text-secondary)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-surface-alt)] text-[var(--text-primary)]'
                    }`}
                  >
                    {statusLabel}
                  </span>
                </div>

                {/* Base URL */}
                <div className="space-y-1">
                  <label
                    htmlFor={`base-url-${id}`}
                    className="block text-[10px] font-semibold tracking-wider uppercase text-[var(--text-muted)]"
                  >
                    Base URL
                  </label>
                  <input
                    id={`base-url-${id}`}
                    type="url"
                    value={provider.baseUrl}
                    readOnly
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)] transition-colors"
                  />
                </div>

                {/* API Key */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`api-key-${id}`}
                      className="block text-[10px] font-semibold tracking-wider uppercase text-[var(--text-muted)]"
                    >
                      API Key
                    </label>
                    {savedKeyId === id && (
                      <span
                        role="status"
                        className="text-[11px] font-medium text-[var(--mint-dot)] inline-flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        <span>Saved</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <input
                        id={`api-key-${id}`}
                        type={
                          !provider.requiresKey || isRevealed
                            ? 'text'
                            : 'password'
                        }
                        value={
                          provider.requiresKey
                            ? (draftKeys[id] ?? '')
                            : 'No key needed'
                        }
                        readOnly={!provider.requiresKey}
                        placeholder={
                          provider.requiresKey
                            ? provider.hasKey
                              ? 'Key saved in vault (paste to replace)'
                              : 'Paste provider API key'
                            : ''
                        }
                        onChange={(e) => {
                          if (!provider.requiresKey) return;
                          const val = e.target.value;
                          setDraftKeys((prev) => ({ ...prev, [id]: val }));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && provider.requiresKey) {
                            e.preventDefault();
                            void handleSaveKey(id);
                          }
                        }}
                        className="w-full pl-3 pr-9 py-2 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] transition-colors"
                      />
                      {provider.requiresKey && (
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedKeys((prev) => ({
                              ...prev,
                              [id]: !prev[id],
                            }))
                          }
                          aria-label={isRevealed ? 'Hide API key' : 'Show API key'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {isRevealed ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                    {provider.requiresKey && (
                      <button
                        type="button"
                        disabled={!(draftKeys[id] ?? '').trim()}
                        onClick={() => void handleSaveKey(id)}
                        className="px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] disabled:opacity-45 text-[var(--text-primary)] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                      >
                        Save
                      </button>
                    )}
                  </div>
                </div>

                {/* Model dropdown */}
                <div className="space-y-1">
                  <label
                    htmlFor={`model-${id}`}
                    className="block text-[10px] font-semibold tracking-wider uppercase text-[var(--text-muted)]"
                  >
                    Model
                  </label>
                  <select
                    id={`model-${id}`}
                    value={provider.selectedModel}
                    onChange={(e) =>
                      onUpdateProvider(id, { selectedModel: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)] transition-colors cursor-pointer"
                  >
                    {!provider.modelsLoaded && !provider.selectedModel && (
                      <option value="">{modelPlaceholder}</option>
                    )}
                    {provider.availableModels.map((modelName) => (
                      <option key={modelName} value={modelName}>
                        {modelName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Actions Footer */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={loadingModelsId === id}
                      onClick={() => handleLoadModels(id)}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 text-[var(--accent-primary-fg)] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap inline-flex items-center gap-1.5"
                    >
                      {loadingModelsId === id && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>
                        {loadingModelsId === id
                          ? 'Loading...'
                          : loadedBannerId === id
                            ? 'Loaded'
                            : 'Load models'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTest(id)}
                      disabled={isTesting}
                      className="px-3.5 py-2 rounded-xl text-xs font-medium bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] disabled:opacity-60 text-[var(--text-primary)] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap flex items-center gap-1.5"
                    >
                      {isTesting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : testResult === 'ok' ? (
                        <Check className="w-3.5 h-3.5 text-[var(--mint-dot)]" />
                      ) : testResult ? (
                        <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                      ) : null}
                      <span>
                        {isTesting
                          ? 'Testing...'
                          : testResult
                            ? TEST_STATUS_LABELS[testResult]
                            : 'Test'}
                      </span>
                    </button>
                  </div>

                  <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                    {provider.privacyNote}
                  </span>
                </div>

                {loadErrors[id] && (
                  <p className="text-[11px] text-rose-400 flex items-center gap-1.5">
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    <span>{loadErrors[id]}</span>
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* Connect your models explanation & vault banner */}
      <div className="space-y-4 pt-2">
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Connect your models
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Paste a key, load that provider&apos;s model list, pick a model.
            Chat then talks only to the provider you selected; every other
            provider stays silent.
          </p>
        </div>

        <div className="rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-strong)]/40 px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 text-xs text-[var(--text-primary)]">
            <KeyRound className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5 sm:mt-0" />
            <span>
              Keys are stored in the Windows credential vault on this PC, never
              in the memory database and never in the code.
            </span>
          </div>
          <span className="text-xs text-[var(--text-secondary)] shrink-0">
            Model lists load live from each provider&apos;s{' '}
            <code className="font-mono">/models</code> endpoint, so retired
            models drop out by themselves.
          </span>
        </div>

        <p className="text-xs text-[var(--text-muted)] pt-1">
          Provider names and logos are trademarks of their owners. ContextBridge
          is not affiliated with or endorsed by them.
        </p>
      </div>
    </div>
  );
};
