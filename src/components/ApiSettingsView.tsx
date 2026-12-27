import React, { useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { PROVIDER_ORDER } from '../data/mockData';
import { ProviderConfig, ProviderId } from '../types';
import { ProviderBadge } from './ProviderBadge';

interface ApiSettingsViewProps {
  providers: Record<ProviderId, ProviderConfig>;
  onUpdateProvider: (id: ProviderId, patch: Partial<ProviderConfig>) => void;
  onLoadModels: (id: ProviderId) => void;
  onTestProvider: (id: ProviderId) => Promise<boolean>;
}

export const ApiSettingsView: React.FC<ApiSettingsViewProps> = ({
  providers,
  onUpdateProvider,
  onLoadModels,
  onTestProvider,
}) => {
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [testingId, setTestingId] = useState<ProviderId | null>(null);
  const [testResults, setTestResults] = useState<
    Partial<Record<ProviderId, 'ok' | 'missing-key'>>
  >({});
  const [loadedBannerId, setLoadedBannerId] = useState<ProviderId | null>(null);

  const handleLoadModels = (id: ProviderId) => {
    onLoadModels(id);
    setLoadedBannerId(id);
    window.setTimeout(() => {
      setLoadedBannerId((prev) => (prev === id ? null : prev));
    }, 1800);
  };

  const handleTest = async (id: ProviderId) => {
    setTestingId(id);
    const ok = await onTestProvider(id);
    setTestingId(null);
    setTestResults((prev) => ({ ...prev, [id]: ok ? 'ok' : 'missing-key' }));
    window.setTimeout(() => {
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
                    onChange={(e) =>
                      onUpdateProvider(id, { baseUrl: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)] transition-colors"
                  />
                </div>

                {/* API Key */}
                <div className="space-y-1">
                  <label
                    htmlFor={`api-key-${id}`}
                    className="block text-[10px] font-semibold tracking-wider uppercase text-[var(--text-muted)]"
                  >
                    API Key
                  </label>
                  <div className="relative">
                    <input
                      id={`api-key-${id}`}
                      type={
                        !provider.requiresKey || isRevealed
                          ? 'text'
                          : 'password'
                      }
                      value={
                        provider.requiresKey
                          ? provider.apiKey
                          : 'No key needed'
                      }
                      readOnly={!provider.requiresKey}
                      placeholder={
                        provider.requiresKey ? 'Paste provider API key' : ''
                      }
                      onChange={(e) => {
                        if (!provider.requiresKey) return;
                        const val = e.target.value;
                        onUpdateProvider(id, {
                          apiKey: val,
                          status: val.trim() ? 'connected' : 'add-key',
                        });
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
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleLoadModels(id)}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-primary-fg)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {loadedBannerId === id ? 'Loaded' : 'Load models'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTest(id)}
                    disabled={isTesting}
                    className="px-3.5 py-2 rounded-xl text-xs font-medium bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                  >
                    {isTesting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : testResult === 'ok' ? (
                      <Check className="w-3.5 h-3.5 text-[var(--mint-dot)]" />
                    ) : null}
                    <span>
                      {testResult === 'ok'
                        ? 'Reachable'
                        : testResult === 'missing-key'
                          ? 'Key needed'
                          : 'Test'}
                    </span>
                  </button>
                </div>

                <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                  {provider.privacyNote}
                </span>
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
