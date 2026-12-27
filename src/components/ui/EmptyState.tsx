import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}) => (
  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 px-6 py-12 text-center dark:border-slate-800 dark:bg-atlas-secondary/40">
    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-atlas-gold/10 text-atlas-gold">
      <Icon className="h-6 w-6" />
    </div>
    <h3 className="text-base font-semibold text-slate-900 dark:text-atlas-text">{title}</h3>
    <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-atlas-muted">{description}</p>
    {actionLabel && onAction && (
      <button onClick={onAction} className="atlas-btn-primary mt-5">
        {actionLabel}
      </button>
    )}
  </div>
);
