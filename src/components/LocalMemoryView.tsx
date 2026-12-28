import React, { useState } from 'react';
import { Database, Lock, Plus, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { MemoryItem, PrivacyLevel, formatRelativeTime } from '../types';

interface LocalMemoryViewProps {
  memories: MemoryItem[];
  onAddMemory: (
    label: string,
    text: string,
    category: MemoryItem['category'],
    privacyLevel: PrivacyLevel
  ) => void;
  onToggleAttach: (id: string) => void;
  onChangePrivacy: (id: string, level: PrivacyLevel) => void;
  onDeleteMemory: (id: string) => void;
}

export const LocalMemoryView: React.FC<LocalMemoryViewProps> = ({
  memories,
  onAddMemory,
  onToggleAttach,
  onChangePrivacy,
  onDeleteMemory,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | PrivacyLevel>('all');
  const [newLabel, setNewLabel] = useState('');
  const [newText, setNewText] = useState('');
  const [newPrivacy, setNewPrivacy] = useState<PrivacyLevel>('local-only');

  const filtered = memories.filter((m) => {
    const matchesSearch =
      m.label.toLowerCase().includes(query.toLowerCase()) ||
      m.text.toLowerCase().includes(query.toLowerCase());
    const matchesFilter = filter === 'all' || m.privacyLevel === filter;
    return matchesSearch && matchesFilter;
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim() || !newText.trim()) return;
    onAddMemory(newLabel.trim(), newText.trim(), 'Project', newPrivacy);
    setNewLabel('');
    setNewText('');
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Local memory store
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Stored in SQLite on this PC. Tag each memory with a privacy level to
            control which models can read it.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] tabular-nums">
          <Database className="w-4 h-4 text-[var(--accent-primary)]" />
          <span>{memories.filter((m) => m.attached).length} attached</span>
          <span aria-hidden="true">·</span>
          <span>{memories.length} total entries</span>
        </div>
      </div>

      {/* Add new memory form */}
      <form
        onSubmit={handleCreate}
        className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 sm:p-5 grid grid-cols-1 md:grid-cols-[180px_1fr_160px_auto] gap-3 items-center"
      >
        <input
          type="text"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          placeholder="Short label"
          aria-label="Memory label"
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
          <option value="local-only">Local only</option>
          <option value="redacted">Redacted</option>
          <option value="cloud-allowed">Cloud allowed</option>
        </select>
        <button
          type="submit"
          className="px-4 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-primary-fg)] transition-colors cursor-pointer whitespace-nowrap"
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
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter stored memories..."
            aria-label="Filter stored memories"
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'cloud-allowed', label: 'Cloud allowed' },
              { id: 'redacted', label: 'Redacted' },
              { id: 'local-only', label: 'Local only' },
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
            No memory entries match your current filter.
          </div>
        ) : (
          filtered.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {item.label}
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
                    onChangePrivacy(item.id, e.target.value as PrivacyLevel)
                  }
                  aria-label={`Privacy level for ${item.label}`}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] cursor-pointer"
                >
                  <option value="local-only">Local only</option>
                  <option value="redacted">Redacted</option>
                  <option value="cloud-allowed">Cloud allowed</option>
                </select>

                <button
                  type="button"
                  onClick={() => onToggleAttach(item.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
                    item.attached
                      ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)]/40 text-[var(--accent-soft-fg)]'
                      : 'bg-[var(--bg-surface-alt)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {item.privacyLevel === 'local-only' ? (
                    <Lock className="w-3 h-3" />
                  ) : (
                    <ShieldCheck className="w-3 h-3" />
                  )}
                  <span>{item.attached ? 'Attached' : 'Attach'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onDeleteMemory(item.id)}
                  aria-label={`Delete ${item.label}`}
                  className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
