import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Columns2,
  Menu,
  Moon,
  Plus,
  Sun,
} from 'lucide-react';
import {
  AppView,
  ChatThread,
  PROVIDER_ORDER,
  ProviderConfig,
  ProviderId,
} from '../types';
import { ProviderBadge } from './ProviderBadge';

interface TopBarProps {
  activeView: AppView;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenMobileSidebar: () => void;
  activeThread?: ChatThread;
  providers: Record<ProviderId, ProviderConfig>;
  attachedMemoriesCount: number;
  onSwitchChatModel: (providerId: ProviderId) => void;
  onSelectChatModelName?: (providerId: ProviderId, model: string) => void;
  onNewChatWithModel?: (providerId: ProviderId) => void;
  onCompareFromChat: () => void;
  onBackToDashboard: () => void;
  onOpenApiKeysModal: () => void;
  compareButtonRef?: React.RefObject<HTMLButtonElement | null>;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  theme,
  onToggleTheme,
  onOpenMobileSidebar,
  activeThread,
  providers,
  attachedMemoriesCount,
  onSwitchChatModel,
  onSelectChatModelName,
  onNewChatWithModel,
  onCompareFromChat,
  onBackToDashboard,
  onOpenApiKeysModal,
  compareButtonRef,
}) => {
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);
  const switcherButtonRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!switcherOpen) return;

    const handleOutside = (e: MouseEvent) => {
      if (
        switcherRef.current &&
        !switcherRef.current.contains(e.target as Node)
      ) {
        setSwitcherOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSwitcherOpen(false);
        switcherButtonRef.current?.focus();
        return;
      }

      if (!listboxRef.current) return;
      const options = Array.from(
        listboxRef.current.querySelectorAll<HTMLButtonElement>('[role="option"]')
      );
      if (options.length === 0) return;

      const currentIdx = options.indexOf(
        document.activeElement as HTMLButtonElement
      );

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % options.length;
        options[nextIdx].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx =
          currentIdx <= 0 ? options.length - 1 : currentIdx - 1;
        options[prevIdx].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        options[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        options[options.length - 1].focus();
      }
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    const raf = window.requestAnimationFrame(() => {
      const selected = listboxRef.current?.querySelector<HTMLButtonElement>(
        '[role="option"][aria-selected="true"]'
      );
      (
        selected ??
        listboxRef.current?.querySelector<HTMLButtonElement>('[role="option"]')
      )?.focus();
    });

    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [switcherOpen]);

  const activeProvider =
    providers[activeThread?.activeProviderId ?? 'groq'];
  const ollamaProvider = providers.ollama;

  const viewTitles: Record<AppView, string> = {
    dashboard: 'Workspace',
    chat: activeThread?.title ?? 'Chat',
    comparison: 'Comparison',
    memory: 'Local memory',
    privacy: 'Privacy routing',
    'api-settings': 'API settings',
  };

  return (
    <header className="h-16 px-4 sm:px-6 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex items-center justify-between gap-4 shrink-0">
      {/* Left Zone: Mobile menu + Chat Model Switcher or View Label */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-4 h-4" />
        </button>

        {activeView === 'chat' && activeThread ? (
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
            <button
              type="button"
              onClick={onBackToDashboard}
              aria-label="Back to Dashboard"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[44px] py-1.5 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Dashboard</span>
            </button>

            {/* Top-left Model Switcher */}
            <div className="relative" ref={switcherRef}>
              <button
                ref={switcherButtonRef}
                type="button"
                onClick={() => setSwitcherOpen((prev) => !prev)}
                aria-expanded={switcherOpen}
                aria-haspopup="listbox"
                className="flex items-center gap-2.5 pl-2 pr-3 min-h-[44px] py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
              >
                <ProviderBadge provider={activeProvider} size="sm" />
                <div className="text-left min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)] leading-tight whitespace-nowrap">
                    {activeProvider.name}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--text-muted)] leading-tight truncate max-w-[140px]">
                    {activeProvider.selectedModel || 'Choose model'}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              </button>

              {switcherOpen && (
                <div
                  ref={listboxRef}
                  role="listbox"
                  aria-label="Switch model"
                  className="absolute left-0 top-full mt-2 w-72 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-xl py-1.5 z-40"
                >
                  <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Switch model (carries history)
                  </div>
                  {activeProvider.availableModels.length > 1 && onSelectChatModelName && (
                    <div className="px-3 pb-2 border-b border-[var(--border-subtle)] mb-1">
                      <select
                        aria-label={`Select model for ${activeProvider.name}`}
                        value={activeProvider.selectedModel}
                        onChange={(e) =>
                          onSelectChatModelName(activeProvider.id, e.target.value)
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer"
                      >
                        {activeProvider.availableModels.map((modelName) => (
                          <option key={modelName} value={modelName}>
                            {modelName}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {PROVIDER_ORDER.map((id) => {
                    const p = providers[id];
                    const isCurrent = p.id === activeThread.activeProviderId;
                    return (
                      <div
                        key={id}
                        className={`flex items-center gap-1 px-2 py-1 transition-colors ${
                          isCurrent
                            ? 'bg-[var(--accent-soft)]'
                            : 'hover:bg-[var(--bg-surface-alt)]'
                        }`}
                      >
                        <button
                          type="button"
                          role="option"
                          aria-selected={isCurrent}
                          onClick={() => {
                            setSwitcherOpen(false);
                            if (!isCurrent) {
                              onSwitchChatModel(id);
                            }
                          }}
                          className="flex-1 min-w-0 px-1 py-1 flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          <ProviderBadge provider={p} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center justify-between gap-2">
                              <span>{p.name}</span>
                              {p.isLocal ? (
                                <span className="text-[10px] font-medium text-[var(--text-muted)]">
                                  Local
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                              {p.selectedModel ||
                                p.availableModels[0] ||
                                'No model selected'}
                            </div>
                          </div>
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor:
                                p.status === 'add-key'
                                  ? 'var(--border-strong)'
                                  : 'var(--mint-dot)',
                            }}
                            title={
                              p.status === 'add-key' ? 'Key not set' : 'Ready'
                            }
                          />
                        </button>
                        {onNewChatWithModel && (
                          <button
                            type="button"
                            onClick={() => {
                              setSwitcherOpen(false);
                              onNewChatWithModel(id);
                            }}
                            title={`New chat with ${p.name}`}
                            aria-label={`New chat with ${p.name}`}
                            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {onNewChatWithModel && (
                    <div className="mt-1 pt-1 border-t border-[var(--border-subtle)] px-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSwitcherOpen(false);
                          onNewChatWithModel(activeProvider.id);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-semibold text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          New chat with this model ({activeProvider.name})
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <h1 className="hidden sm:block text-sm font-semibold text-[var(--text-primary)] truncate max-w-[260px] md:max-w-[360px]">
              {activeThread.title}
            </h1>
          </div>
        ) : (
          <div className="text-sm font-medium text-[var(--text-secondary)] whitespace-nowrap">
            {viewTitles[activeView]}
          </div>
        )}
      </div>

      {/* Right Zone: Status indicators (moonlit mint dots) + Compare CTA (in Chat) + Theme Switch */}
      <div className="flex items-center gap-2.5 shrink-0">
        {activeView === 'chat' && activeThread ? (
          <>
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] whitespace-nowrap">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: 'var(--mint-dot)' }}
                aria-hidden="true"
              />
              <span>
                Memory{' '}
                <strong className="font-semibold text-[var(--text-primary)] tabular-nums">
                  {attachedMemoriesCount} attached
                </strong>
              </span>
            </div>

            <button
              ref={compareButtonRef}
              type="button"
              onClick={onCompareFromChat}
              className="px-3.5 min-h-[44px] py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-primary-fg)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Columns2 className="w-3.5 h-3.5 shrink-0" />
              <span>Compare</span>
            </button>
          </>
        ) : (
          <div className="hidden md:flex items-center gap-2">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] whitespace-nowrap">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: 'var(--mint-dot)' }}
                aria-hidden="true"
              />
              <span>
                Ollama{' '}
                <strong className="font-semibold text-[var(--text-primary)]">
                  {ollamaProvider.selectedModel || 'llama3.2'} (local)
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] whitespace-nowrap">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: 'var(--mint-dot)' }}
                aria-hidden="true"
              />
              <span>
                Memory{' '}
                <strong className="font-semibold text-[var(--text-primary)]">
                  Synced
                </strong>
              </span>
            </div>

            <button
              type="button"
              onClick={onOpenApiKeysModal}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs text-[var(--text-secondary)] whitespace-nowrap transition-colors cursor-pointer"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: 'var(--mint-dot)' }}
                aria-hidden="true"
              />
              <span>
                Keys{' '}
                <strong className="font-semibold text-[var(--text-primary)]">
                  Windows vault
                </strong>
              </span>
            </button>
          </div>
        )}

        {/* Theme switch */}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
          }
          title={
            theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
          }
          className="w-11 h-11 rounded-full flex items-center justify-center bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4" />
          ) : (
            <Moon className="w-4 h-4" />
          )}
        </button>
      </div>
    </header>
  );
};
