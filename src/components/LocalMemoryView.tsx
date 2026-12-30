import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Database,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { MemoryItem, PrivacyLevel, formatRelativeTime } from '../types';

interface LocalMemoryViewProps {
  memories: MemoryItem[];
  totalCount: number;
  approvedCount: number;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  error?: string | null;
  onRetry?: () => void;
  onAddMemory: (
    label: string,
    text: string,
    category: MemoryItem['category'],
    privacyLevel: PrivacyLevel
  ) => Promise<boolean>;
  onEditMemory: (
    id: string,
    patch: { label?: string; text?: string }
  ) => Promise<boolean>;
  onToggleAttach: (id: string) => void;
  onChangePrivacy: (id: string, level: PrivacyLevel) => void;
  onDeleteMemory: (id: string) => void;
}

export const LocalMemoryView: React.FC<LocalMemoryViewProps> = ({
  memories,
  totalCount,
  approvedCount,
  searchQuery,
  onSearchQueryChange,
  error = null,
  onRetry,
  onAddMemory,
  onEditMemory,
  onToggleAttach,
  onChangePrivacy,
  onDeleteMemory,
}) => {
  const [filter, setFilter] = useState<'all' | PrivacyLevel>('all');
  const [newLabel, setNewLabel] = useState('');
  const [newText, setNewText] = useState('');
  const [newPrivacy, setNewPrivacy] = useState<PrivacyLevel>('local-only');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editText, setEditText] = useState('');

  const filtered = memories.filter((m) => {
    return filter === 'all' || m.privacyLevel === filter;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    const ok = await onAddMemory(
      newLabel.trim(),
      newText.trim(),
      'Project',
      newPrivacy
    );
    if (ok) {
      setNewLabel('');
      setNewText('');
    }
  };

  const startEditing = (item: MemoryItem) => {
    setEditingId(item.id);
    setEditLabel(item.tags ?? item.label);
    setEditText(item.text);
  };

  const handleSaveEdit = async (e: React.FormEvent, id: string) => {
    e.preventDefault();
    if (!editText.trim()) return;
    const ok = await onEditMemory(id, {
      label: editLabel.trim(),
      text: editText.trim(),
    });
    if (ok) {
      setEditingId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Local memory store
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Stored in SQLite on this PC. Approved private memories go only to
            Ollama; cloud-allowed memories can be shared across models.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] tabular-nums">
          <Database className="w-4 h-4 text-[var(--accent-primary)]" />
          <span>{approvedCount} approved</span>
          <span aria-hidden="true">·</span>
          <span>{totalCount} total entries</span>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-[var(--bg-surface)] border border-rose-500/40 px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2 text-[var(--text-primary)] min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="break-words">{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-3 py-1 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Add new memory form */}
      <form
        onSubmit={(e) => void handleCreate(e)}
        className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 sm:p-5 grid grid-cols-1 md:grid-cols-[180px_1fr_180px_auto] gap-3 items-center"
      >
        <input
          type="text"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          placeholder="Tags (optional)"
          aria-label="Memory tags"
          className="px-3 py-2 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
        />
        <input
          type="text"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Fact or preference to carry across LLMs..."
          aria-label="Memory content"
          className="px-3 py-2 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
        />
        <select
          value={newPrivacy}
          onChange={(e) => setNewPrivacy(e.target.value as PrivacyLevel)}
          aria-label="Privacy level"
          className="px-3 py-2 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer"
        >
          <option value="local-only">Private (Ollama only)</option>
          <option value="cloud-allowed">Cloud allowed</option>
        </select>
        <button
          type="submit"
          disabled={!newText.trim()}
          className="px-4 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 text-[var(--accent-primary-fg)] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add memory</span>
        </button>
      </form>

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search stored memories..."
            aria-label="Search stored memories"
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'cloud-allowed', label: 'Cloud allowed' },
              { id: 'local-only', label: 'Private' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Memory entries */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-8 text-center text-sm text-[var(--text-muted)]">
            {totalCount === 0
              ? 'No memories saved yet. Add one above.'
              : 'No memory entries match your current search or filter.'}
          </div>
        ) : (
          filtered.map((item) => {
            const isEditing = editingId === item.id;
            const isApproved = item.status === 'approved' || item.attached;

            return (
              <div
                key={item.id}
                className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => void handleSaveEdit(e, item.id)}
                    className="flex-1 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center"
                  >
                    <input
                      type="text"
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      placeholder="Tags (optional)"
                      aria-label="Edit memory tags"
                      className="sm:w-44 px-3 py-2 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                    />
                    <input
                      type="text"
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      aria-label="Edit memory text"
                      autoFocus
                      className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="submit"
                        disabled={!editText.trim()}
                        className="px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 text-[var(--accent-primary-fg)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel edit"
                        className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {item.label}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                            isApproved
                              ? 'border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent-soft-fg)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--text-muted)]'
                          }`}
                        >
                          {isApproved ? 'Approved' : 'Pending'}
                        </span>
                        <span className="text-[var(--text-muted)]">·</span>
                        <span className="text-[var(--text-muted)]">
                          {item.sourceThread}
                        </span>
                        <span className="text-[var(--text-muted)]">·</span>
                        <span className="font-mono text-[var(--text-muted)] tabular-nums">
                          {formatRelativeTime(item.createdAt || item.updatedAt)}
                        </span>
                      </div>
                      <p className="text-sm text-[var(--text-secondary)]">
                        {item.text}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={item.privacyLevel}
                        onChange={(e) =>
                          onChangePrivacy(
                            item.id,
                            e.target.value as PrivacyLevel
                          )
                        }
                        aria-label={`Privacy level for ${item.label}`}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] cursor-pointer"
                      >
                        <option value="local-only">Private (Ollama only)</option>
                        <option value="cloud-allowed">Cloud allowed</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => onToggleAttach(item.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
                          isApproved
                            ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)]/40 text-[var(--accent-soft-fg)]'
                            : 'bg-[var(--bg-surface-alt)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)]'
                        }`}
                      >
                        {item.privacyLevel === 'local-only' ? (
                          <Lock className="w-3 h-3" />
                        ) : (
                          <ShieldCheck className="w-3 h-3" />
                        )}
                        <span>{isApproved ? 'Approved' : 'Approve'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => startEditing(item)}
                        aria-label={`Edit ${item.label}`}
                        title="Edit memory"
                        className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteMemory(item.id)}
                        aria-label={`Delete ${item.label}`}
                        title="Delete memory"
                        className="p-2 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-[var(--bg-surface-alt)] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
