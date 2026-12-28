import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import * as api from '../api';
import { PrivacySettings } from '../types';

export const PrivacyRoutingView: React.FC = () => {
  const [settings, setSettings] = useState<PrivacySettings>({
    strictLocalMode: false,
    stripIdentifiers: true,
    requireApproval: true,
  });
  const controllersRef = useRef<Set<AbortController>>(new Set());

  useEffect(() => {
    const controller = new AbortController();
    api
      .getPrivacySettings(controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setSettings(loaded);
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      });
    return () => {
      controller.abort();
      controllersRef.current.forEach((c) => c.abort());
      controllersRef.current.clear();
    };
  }, []);

  const toggleSetting = (key: keyof PrivacySettings) => {
    const nextValue = !settings[key];
    setSettings((prev) => ({ ...prev, [key]: nextValue }));
    const controller = new AbortController();
    controllersRef.current.add(controller);
    void api
      .updatePrivacySettings({ [key]: nextValue }, controller.signal)
      .then((updated) => {
        if (!controller.signal.aborted) setSettings(updated);
      })
      .catch((err) => {
        if (!api.isAbortError(err)) throw err;
      })
      .finally(() => {
        controllersRef.current.delete(controller);
      });
  };

  const { strictLocalMode, stripIdentifiers, requireApproval } = settings;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Privacy routing
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Control how prompts and local memories are filtered before leaving your
          machine.
        </p>
      </div>

      {/* Hand-sketch architectural routing pipeline */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Request isolation pipeline
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            Other providers stay silent during single-model chat
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-3">
          <div className="p-3.5 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)]">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              1. Dashboard / Chat
            </div>
            <div className="text-xs text-[var(--text-secondary)] mt-0.5">
              Prompt + local SQLite retrieval
            </div>
          </div>

          <ArrowRight className="w-4 h-4 text-[var(--accent-primary)] mx-auto rotate-90 sm:rotate-0" />

          <div className="p-3.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-strong)]">
            <div className="text-xs font-semibold text-[var(--accent-soft-fg)]">
              2. Privacy Router
            </div>
            <div className="text-xs text-[var(--text-secondary)] mt-0.5">
              {strictLocalMode
                ? 'Strict local: blocks all cloud endpoints'
                : 'Filters memories by privacy level'}
            </div>
          </div>

          <ArrowRight className="w-4 h-4 text-[var(--accent-primary)] mx-auto rotate-90 sm:rotate-0" />

          <div className="p-3.5 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)]">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              3. Selected Provider Only
            </div>
            <div className="text-xs text-[var(--text-secondary)] mt-0.5">
              {strictLocalMode
                ? 'Ollama (llama3.2) local endpoint'
                : 'Approved payload sent to active model'}
            </div>
          </div>
        </div>
      </div>

      {/* Routing Rules */}
      <div className="space-y-3">
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <Lock className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>Strict local-only mode</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Route every prompt exclusively to Ollama on localhost:11434 and
              disable outbound cloud calls.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={strictLocalMode}
            aria-label="Strict local-only mode"
            onClick={() => toggleSetting('strictLocalMode')}
            className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
              strictLocalMode
                ? 'bg-[var(--accent-primary)]'
                : 'bg-[var(--border-strong)]'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                strictLocalMode ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>Redact local paths &amp; emails before cloud calls</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Replace Windows user paths and credentials with safe tokens before
              sending context to Gemini, Groq, Mistral, or OpenRouter.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={stripIdentifiers}
            aria-label="Redact local paths and emails before cloud calls"
            onClick={() => toggleSetting('stripIdentifiers')}
            className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
              stripIdentifiers
                ? 'bg-[var(--accent-primary)]'
                : 'bg-[var(--border-strong)]'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                stripIdentifiers ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-[var(--text-primary)]">
              Require approval before saving new memories
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Extract candidate facts after a reply and wait for your approval
              before writing them to SQLite.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={requireApproval}
            aria-label="Require approval before saving new memories"
            onClick={() => toggleSetting('requireApproval')}
            className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
              requireApproval
                ? 'bg-[var(--accent-primary)]'
                : 'bg-[var(--border-strong)]'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                requireApproval ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
};
