import React from 'react';
import { ProviderConfig } from '../types';

export const ContextBridgeLogo: React.FC<{ className?: string }> = ({
  className = 'w-8 h-8',
}) => (
  <div
    className={`${className} rounded-xl bg-[#5B3FD6] dark:bg-[#A58BFF] text-white dark:text-[#0C0912] flex items-center justify-center shrink-0 shadow-xs`}
    aria-hidden="true"
  >
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className="w-5 h-5"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 17V7.5a.5.5 0 0 1 .85-.35L12 13l6.15-5.85a.5.5 0 0 1 .85.35V17" />
      <path d="M5 17h3M16 17h3" />
    </svg>
  </div>
);

interface ProviderBadgeProps {
  provider: ProviderConfig;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'color' | 'placeholder';
}

export const ProviderBadge: React.FC<ProviderBadgeProps> = ({
  provider,
  size = 'md',
  variant = 'color',
}) => {
  const sizeClasses =
    size === 'sm'
      ? 'w-6 h-6 text-[10px] rounded-md'
      : size === 'lg'
        ? 'w-10 h-10 text-sm rounded-xl'
        : 'w-8 h-8 text-xs rounded-lg';

  if (variant === 'placeholder') {
    return (
      <span
        className={`${sizeClasses} inline-flex items-center justify-center font-mono font-medium shrink-0 border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--text-secondary)]`}
        aria-hidden="true"
      >
        {provider.monogram}
      </span>
    );
  }

  return (
    <span
      className={`${sizeClasses} inline-flex items-center justify-center font-semibold shrink-0 tracking-tight transition-colors`}
      style={{
        backgroundColor: 'var(--badge-bg)',
        color: 'var(--badge-fg)',
      }}
      data-provider={provider.id}
      aria-hidden="true"
    >
      <style>{`
        [data-provider="${provider.id}"] {
          --badge-bg: ${provider.badgeBgLight};
          --badge-fg: ${provider.badgeTextLight};
        }
        .dark [data-provider="${provider.id}"] {
          --badge-bg: ${provider.badgeBgDark};
          --badge-fg: ${provider.badgeTextDark};
        }
      `}</style>
      {provider.monogram}
    </span>
  );
};
