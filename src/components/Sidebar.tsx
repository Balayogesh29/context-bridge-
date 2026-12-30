import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Database,
  Info,
  KeyRound,
  Keyboard,
  LayoutGrid,
  Pencil,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  SunMoon,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppView,
  ChatThread,
  ProviderConfig,
  ProviderId,
  SettingsSubSection,
} from '../types';
import { ContextBridgeLogo } from './ProviderBadge';

interface SidebarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  threads: ChatThread[];
  activeThreadId: string;
  onSelectThread: (threadId: string) => void;
  onNewChat: () => void;
  onCreateThread: () => void;
  onRenameThread: (threadId: string, title: string) => void;
  onDeleteThread: (threadId: string) => void;
  providers: Record<ProviderId, ProviderConfig>;
  onOpenSettingsSection: (section: SettingsSubSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onSelectView,
  threads,
  activeThreadId,
  onSelectThread,
  onNewChat,
  onCreateThread,
  onRenameThread,
  onDeleteThread,
  providers,
  onOpenSettingsSection,
  mobileOpen,
  onCloseMobile,
}) => {
  const [chatSearch, setChatSearch] = useState('');
  const [editingThreadId, setEditingThreadId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const settingsMenuListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuOpen(false);
        settingsButtonRef.current?.focus();
        return;
      }
      if (!settingsMenuListRef.current) return;
      const items = Array.from(
        settingsMenuListRef.current.querySelectorAll<HTMLButtonElement>(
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
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    const raf = window.requestAnimationFrame(() => {
      settingsMenuListRef.current
        ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
        ?.focus();
    });
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const filteredThreads = threads.filter((t) =>
    t.title.toLowerCase().includes(chatSearch.trim().toLowerCase())
  );

  const navItems: { id: AppView; label: string; icon: React.ReactNode }[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: <LayoutGrid className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'comparison',
      label: 'Comparison',
      icon: <Columns2 className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'memory',
      label: 'Local memory',
      icon: <Database className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'privacy',
      label: 'Privacy routing',
      icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'api-settings',
      label: 'API settings',
      icon: <KeyRound className="w-4 h-4 shrink-0" />,
    },
  ];

  const handleSettingsItem = (section: SettingsSubSection) => {
    setMenuOpen(false);
    onOpenSettingsSection(section);
  };

  const sidebarBody = (
    <aside className="w-[260px] h-full flex flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] select-none">
      {/* Brand header */}
      <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            onSelectView('dashboard');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)]"
        >
          <ContextBridgeLogo className="w-8 h-8" />
          <div className="min-w-0">
            <div className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)] leading-tight whitespace-nowrap">
              ContextBridge
            </div>
            <div className="text-[10px] font-medium tracking-wider uppercase text-[var(--text-muted)] whitespace-nowrap">
              Local-first memory
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary New Chat CTA */}
      <div className="px-3.5 pb-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="w-full py-2.5 px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-primary-fg)] transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>New chat</span>
        </button>
      </div>

      {/* Navigation */}
      <nav className="px-3 space-y-0.5" aria-label="Primary navigation">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Recent Chats Section */}
      <div className="mt-5 px-3.5 flex-1 min-h-0 flex flex-col">
        <div className="flex items-center justify-between mb-2 px-1">
          <span className="text-[11px] font-semibold tracking-wider uppercase text-[var(--text-muted)]">
            Recent chats
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
              {threads.length}
            </span>
            <button
              type="button"
              onClick={() => {
                onCreateThread();
                onCloseMobile();
              }}
              title="Create blank chat thread"
              aria-label="Create blank chat thread"
              className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Search input */}
        <div className="relative mb-2.5">
          <Search
            className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={chatSearch}
            onChange={(e) => setChatSearch(e.target.value)}
            placeholder="Search chat history"
            aria-label="Search chat history"
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] transition-colors"
          />
        </div>

        {/* Chat list */}
        <div className="flex-1 overflow-y-auto space-y-1 pr-0.5 pb-2">
          {filteredThreads.length === 0 ? (
            <div className="px-2 py-4 text-xs text-[var(--text-muted)] text-center">
              {threads.length === 0 ? 'No chats yet' : 'No matching threads'}
            </div>
          ) : (
            filteredThreads.map((thread) => {
              const isSelected =
                activeView === 'chat' && activeThreadId === thread.id;
              const isEditing = editingThreadId === thread.id;
              const provider = providers[thread.activeProviderId];

              if (isEditing) {
                return (
                  <form
                    key={thread.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (editingTitle.trim()) {
                        onRenameThread(thread.id, editingTitle.trim());
                      }
                      setEditingThreadId(null);
                    }}
                    className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--accent-primary)]"
                  >
                    <input
                      type="text"
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          setEditingThreadId(null);
                        }
                      }}
                      autoFocus
                      aria-label="Edit chat title"
                      className="flex-1 min-w-0 bg-transparent text-[13px] text-[var(--text-primary)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Save chat title"
                      className="p-1 rounded text-[var(--mint-dot)] hover:bg-[var(--bg-surface-alt)] cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingThreadId(null)}
                      aria-label="Cancel rename"
                      className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                );
              }

              return (
                <div
                  key={thread.id}
                  className={`group flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors duration-150 ${
                    isSelected
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium border border-[var(--border-strong)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] border border-transparent'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectThread(thread.id);
                      onCloseMobile();
                    }}
                    className="flex items-center gap-2.5 flex-1 min-w-0 py-0.5 text-left cursor-pointer"
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: provider?.dotColor ?? '#A58BFF',
                      }}
                      aria-hidden="true"
                    />
                    <span className="truncate flex-1">{thread.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingThreadId(thread.id);
                      setEditingTitle(thread.title);
                    }}
                    aria-label={`Rename ${thread.title}`}
                    title="Rename chat"
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-opacity shrink-0"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteThread(thread.id)}
                    aria-label={`Delete ${thread.title}`}
                    title="Delete chat"
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-[var(--text-muted)] hover:text-rose-400 cursor-pointer transition-opacity shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom-left Settings corner & popover menu */}
      <div
        className="p-3 border-t border-[var(--border-subtle)] relative"
        ref={menuRef}
      >
        {menuOpen && (
          <div
            ref={settingsMenuListRef}
            role="menu"
            aria-label="Settings corner menu"
            className="absolute bottom-full left-3 right-3 mb-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-lg py-1.5 z-50"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => handleSettingsItem('api-keys')}
              className="w-full px-3 py-2 text-left text-sm flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-soft-fg)] transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>API keys</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleSettingsItem('privacy')}
              className="w-full px-3 py-2 text-left text-sm flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-soft-fg)] transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Privacy routing</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleSettingsItem('appearance')}
              className="w-full px-3 py-2 text-left text-sm flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-soft-fg)] transition-colors cursor-pointer"
            >
              <SunMoon className="w-4 h-4 shrink-0" />
              <span>Appearance</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleSettingsItem('shortcuts')}
              className="w-full px-3 py-2 text-left text-sm flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-soft-fg)] transition-colors cursor-pointer"
            >
              <Keyboard className="w-4 h-4 shrink-0" />
              <span>Keyboard shortcuts</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleSettingsItem('about')}
              className="w-full px-3 py-2 text-left text-sm flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-soft-fg)] transition-colors cursor-pointer"
            >
              <Info className="w-4 h-4 shrink-0" />
              <span>About</span>
            </button>
          </div>
        )}

        <button
          ref={settingsButtonRef}
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors cursor-pointer text-left"
        >
          <span className="w-8 h-8 rounded-full bg-[var(--accent-soft)] text-[var(--accent-soft-fg)] font-semibold text-xs flex items-center justify-center shrink-0">
            L
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
              Local profile
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">
              Settings and API keys
            </div>
          </div>
          <Settings className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
        </button>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div className="hidden lg:block h-full shrink-0">{sidebarBody}</div>

      {/* Mobile slide-over sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
};
