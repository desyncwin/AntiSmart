import React from 'react';
import {
  Car,
  Droplets,
  Lightbulb,
  ShieldAlert,
  Trash2,
  Trees,
  Clock,
  Loader2,
  CheckCircle2,
  Cpu,
  Sparkles,
  FlaskConical,
} from 'lucide-react';
import { IssueCategory, IssuePriority, IssueStatus, Language } from '../types';
import { CATEGORY_TEXT, PRIORITY_TEXT, STATUS_TEXT, UI_TEXT } from '../i18n';

export const PRIORITY_COLORS: Record<
  IssuePriority,
  { hex: string; darkHex: string; bg: string; text: string; border: string; dot: string }
> = {
  low: {
    hex: '#64748b',
    darkHex: '#94a3b8',
    bg: 'bg-slate-100 dark:bg-slate-800',
    text: 'text-slate-700 dark:text-slate-300',
    border: 'border-slate-200 dark:border-slate-700',
    dot: 'bg-slate-400 dark:bg-slate-400',
  },
  medium: {
    hex: '#0284c7',
    darkHex: '#38bdf8',
    bg: 'bg-sky-50 dark:bg-sky-950/70',
    text: 'text-sky-700 dark:text-sky-300',
    border: 'border-sky-200 dark:border-sky-800/80',
    dot: 'bg-sky-500 dark:bg-sky-400',
  },
  high: {
    hex: '#ea580c',
    darkHex: '#fb923c',
    bg: 'bg-amber-50 dark:bg-amber-950/60',
    text: 'text-amber-800 dark:text-amber-300',
    border: 'border-amber-200 dark:border-amber-800/80',
    dot: 'bg-amber-500 dark:bg-amber-400',
  },
  critical: {
    hex: '#dc2626',
    darkHex: '#f87171',
    bg: 'bg-rose-50 dark:bg-rose-950/65',
    text: 'text-rose-700 dark:text-rose-300',
    border: 'border-rose-200 dark:border-rose-800/80',
    dot: 'bg-rose-600 dark:bg-rose-400',
  },
};

export const STATUS_STYLES: Record<
  IssueStatus,
  { bg: string; text: string; border: string }
> = {
  new: {
    bg: 'bg-blue-50 dark:bg-blue-950/65',
    text: 'text-blue-700 dark:text-blue-300',
    border: 'border-blue-200 dark:border-blue-800/80',
  },
  in_progress: {
    bg: 'bg-amber-50 dark:bg-amber-950/65',
    text: 'text-amber-700 dark:text-amber-300',
    border: 'border-amber-200 dark:border-amber-800/80',
  },
  resolved: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/65',
    text: 'text-emerald-700 dark:text-emerald-300',
    border: 'border-emerald-200 dark:border-emerald-800/80',
  },
};

export function CategoryIcon({
  category,
  className = 'w-4 h-4',
}: {
  category: IssueCategory;
  className?: string;
}) {
  switch (category) {
    case 'roads':
      return <Car className={className} />;
    case 'water':
      return <Droplets className={className} />;
    case 'electricity':
      return <Lightbulb className={className} />;
    case 'waste':
      return <Trash2 className={className} />;
    case 'safety':
      return <ShieldAlert className={className} />;
    case 'landscaping':
      return <Trees className={className} />;
  }
}

export function CategoryBadge({
  category,
  lang,
}: {
  category: IssueCategory;
  lang: Language;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 max-w-full">
      <CategoryIcon
        category={category}
        className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0"
      />
      <span className="truncate">{CATEGORY_TEXT[category][lang]}</span>
    </span>
  );
}

export function PriorityBadge({
  priority,
  lang,
}: {
  priority: IssuePriority;
  lang: Language;
}) {
  const s = PRIORITY_COLORS[priority];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border ${s.bg} ${s.text} ${s.border}`}
    >
      <span
        className={`w-2 h-2 rounded-full shrink-0 ${s.dot} ${
          priority === 'critical' ? 'animate-pulse' : ''
        }`}
      />
      <span>{PRIORITY_TEXT[priority][lang]}</span>
    </span>
  );
}

export function StatusBadge({
  status,
  lang,
}: {
  status: IssueStatus;
  lang: Language;
}) {
  const s = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap ${s.bg} ${s.text} ${s.border}`}
    >
      {status === 'new' && <Clock className="w-3.5 h-3.5 shrink-0" />}
      {status === 'in_progress' && <Loader2 className="w-3.5 h-3.5 shrink-0" />}
      {status === 'resolved' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
      <span>{STATUS_TEXT[status][lang]}</span>
    </span>
  );
}

export function DemoBadge({ lang }: { lang: Language }) {
  const t = UI_TEXT[lang];
  return (
    <span
      title={t.demoBadgeTooltip}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/70"
    >
      <FlaskConical className="w-3 h-3 shrink-0" />
      <span>{t.demoBadge}</span>
    </span>
  );
}

export function EngineBadge({
  provider,
  lang,
}: {
  provider: string;
  lang: Language;
}) {
  const t = UI_TEXT[lang];
  const isGemini = provider.toLowerCase().includes('gemini');
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border ${
        isGemini
          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
      }`}
    >
      {isGemini ? (
        <Sparkles className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <Cpu className="w-3.5 h-3.5 shrink-0" />
      )}
      <span>{isGemini ? t.engineGemini : t.engineLocal}</span>
    </span>
  );
}
