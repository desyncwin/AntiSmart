import React from 'react';
import {
  X,
  MapPin,
  Sparkles,
  Building2,
  ThumbsUp,
  Calendar,
  CopyCheck,
  MessageSquare,
  Navigation,
  User,
} from 'lucide-react';
import { Issue, Language } from '../types';
import {
  DEPARTMENT_BY_CATEGORY,
  STATUS_TEXT,
  UI_TEXT,
  formatDateTime,
  getLocalizedIssueText,
  localizeDistrict,
} from '../i18n';
import {
  CategoryBadge,
  DemoBadge,
  EngineBadge,
  PriorityBadge,
  StatusBadge,
} from './Badges';

interface IssueDetailModalProps {
  issue: Issue | null;
  lang: Language;
  onClose: () => void;
  onUpvote: (id: number) => void;
  onJumpToMap?: (issue: Issue) => void;
}

export const IssueDetailModal: React.FC<IssueDetailModalProps> = ({
  issue,
  lang,
  onClose,
  onUpvote,
  onJumpToMap,
}) => {
  if (!issue) return null;
  const t = UI_TEXT[lang];
  const loc = getLocalizedIssueText(issue, lang);
  const deptLocalized = DEPARTMENT_BY_CATEGORY[issue.category]?.[lang] || issue.department;

  const steps: Array<{ key: 'new' | 'in_progress' | 'resolved'; active: boolean }> = [
    { key: 'new', active: true },
    {
      key: 'in_progress',
      active: issue.status === 'in_progress' || issue.status === 'resolved',
    },
    { key: 'resolved', active: issue.status === 'resolved' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-100 dark:border-slate-800 px-5 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-slate-900 dark:bg-sky-600 text-white">
              {issue.ticket_code}
            </span>
            <StatusBadge status={issue.status} lang={lang} />
            <PriorityBadge priority={issue.priority} lang={lang} />
            {issue.is_demo && <DemoBadge lang={lang} />}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            aria-label={t.closeLabel}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Summary & Meta */}
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2.5">
              <CategoryBadge category={issue.category} lang={lang} />
              {issue.duplicate_of_code && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/80">
                  <CopyCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {t.duplicateBadge}: {issue.duplicate_of_code}
                  </span>
                </span>
              )}
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-50 leading-snug">
              {loc.summary}
            </h3>
            <div className="mt-3 bg-slate-50 dark:bg-slate-800/70 rounded-xl p-4 border border-slate-200/70 dark:border-slate-700/70">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 block mb-1">
                {t.originalTextLabel}
              </span>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                {issue.description}
              </p>
            </div>
          </div>

          {/* Photo Evidence */}
          {issue.photo_url && (
            <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900">
              <img
                src={issue.photo_url}
                alt={loc.summary}
                className="w-full max-h-80 object-contain mx-auto"
              />
            </div>
          )}

          {/* Status Timeline */}
          <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 border border-slate-200/70 dark:border-slate-700/70">
            <div className="grid grid-cols-3 gap-2">
              {steps.map((step, idx) => (
                <div key={step.key} className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        step.active
                          ? step.key === 'resolved'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-sky-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {idx + 1}
                    </div>
                    <div
                      className={`h-1 flex-1 rounded-full ${
                        step.active
                          ? step.key === 'resolved'
                            ? 'bg-emerald-500'
                            : 'bg-sky-500'
                          : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      step.active
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {STATUS_TEXT[step.key][lang]}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Classification Passport (Honest Engine Label) */}
          <div className="rounded-xl border border-sky-200/80 dark:border-sky-900/80 bg-gradient-to-br from-sky-50/70 to-white dark:from-sky-950/35 dark:to-slate-900 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>{t.aiPassport}</span>
              </div>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.aiConfidence}:{' '}
                <strong className="text-slate-800 dark:text-slate-100">
                  {Math.round(issue.ai_confidence * 100)}%
                </strong>
              </span>
            </div>

            <div>
              <EngineBadge provider={issue.ai_provider} lang={lang} />
            </div>

            <div className="flex items-start gap-2.5 text-sm">
              <Building2 className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">
                  {t.recommendedDept}:
                </span>
                <span className="font-medium text-slate-800 dark:text-slate-100">
                  {deptLocalized}
                </span>
              </div>
            </div>
          </div>

          {/* Official Admin Comment */}
          {loc.adminComment && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/40 p-4 flex items-start gap-3">
              <MessageSquare className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                  {t.officialResponse}
                </div>
                <p className="text-sm text-emerald-950 dark:text-emerald-100 mt-1">
                  {loc.adminComment}
                </p>
              </div>
            </div>
          )}

          {/* Location & Date Footer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600 dark:text-slate-300 pt-1">
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/70 px-3 py-2.5 rounded-lg border border-slate-200/70 dark:border-slate-700/70">
              <MapPin className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span className="truncate font-medium">
                {loc.address} ({localizeDistrict(issue.district, lang)})
              </span>
            </div>
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/70 px-3 py-2.5 rounded-lg border border-slate-200/70 dark:border-slate-700/70">
              <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
              <span>{formatDateTime(issue.created_at, lang)}</span>
              {issue.reporter_name && (
                <>
                  <span className="text-slate-300 dark:text-slate-600">•</span>
                  <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{issue.reporter_name}</span>
                </>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              onClick={() => onUpvote(issue.id)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/70 border border-sky-200/80 dark:border-sky-800 transition-colors"
            >
              <ThumbsUp className="w-4 h-4" />
              <span>{t.supportIssue}</span>
              <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-white dark:bg-slate-900 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                {issue.upvotes}
              </span>
            </button>

            {onJumpToMap && (
              <button
                onClick={() => {
                  onJumpToMap(issue);
                  onClose();
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium bg-slate-900 dark:bg-sky-600 text-white hover:bg-slate-800 dark:hover:bg-sky-500 transition-colors"
              >
                <Navigation className="w-4 h-4" />
                <span>{t.viewOnMapBtn}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
