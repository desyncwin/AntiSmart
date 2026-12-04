import React, { useMemo, useState } from 'react';
import {
  Search,
  MapPin,
  CopyCheck,
  MessageSquare,
  ThumbsUp,
  Navigation,
  RotateCcw,
  Inbox,
} from 'lucide-react';
import { Issue, IssueCategory, IssuePriority, IssueStatus, Language } from '../types';
import {
  CATEGORY_TEXT,
  DEPARTMENT_BY_CATEGORY,
  PRIORITY_TEXT,
  STATUS_TEXT,
  UI_TEXT,
  formatDateTime,
  getLocalizedIssueText,
} from '../i18n';
import { CategoryBadge, DemoBadge, PriorityBadge, StatusBadge } from './Badges';

interface RegistryViewProps {
  issues: Issue[];
  lang: Language;
  onSelectIssue: (issue: Issue) => void;
  onJumpToMap: (issue: Issue) => void;
  onUpvote: (id: number) => void;
}

export const RegistryView: React.FC<RegistryViewProps> = ({
  issues,
  lang,
  onSelectIssue,
  onJumpToMap,
  onUpvote,
}) => {
  const t = UI_TEXT[lang];
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((i) => {
      if (statusFilter !== 'all' && i.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && i.category !== categoryFilter) return false;
      if (priorityFilter !== 'all' && i.priority !== priorityFilter) return false;
      if (!q) return true;
      const loc = getLocalizedIssueText(i, lang);
      return (
        i.ticket_code.toLowerCase().includes(q) ||
        loc.summary.toLowerCase().includes(q) ||
        i.ai_summary.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q) ||
        loc.address.toLowerCase().includes(q) ||
        i.address.toLowerCase().includes(q) ||
        i.district.toLowerCase().includes(q)
      );
    });
  }, [issues, search, statusFilter, categoryFilter, priorityFilter, lang]);

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-soft p-5 sm:p-6 space-y-4 transition-colors">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
            {t.registryTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.registrySub}</p>
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            />
          </div>

          <div className="md:col-span-7 flex flex-wrap items-center gap-2.5">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label={t.filterStatus}
              className="px-3 py-2.5 rounded-xl text-xs sm:text-sm font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-sky-500"
            >
              <option value="all">{t.allStatuses}</option>
              {(Object.keys(STATUS_TEXT) as IssueStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_TEXT[st][lang]}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label={t.filterCategory}
              className="px-3 py-2.5 rounded-xl text-xs sm:text-sm font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-sky-500 max-w-[230px]"
            >
              <option value="all">{t.allCategories}</option>
              {(Object.keys(CATEGORY_TEXT) as IssueCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_TEXT[cat][lang]}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              aria-label={t.filterPriority}
              className="px-3 py-2.5 rounded-xl text-xs sm:text-sm font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-sky-500"
            >
              <option value="all">{t.allPriorities}</option>
              {(Object.keys(PRIORITY_TEXT) as IssuePriority[]).map((pr) => (
                <option key={pr} value={pr}>
                  {PRIORITY_TEXT[pr][lang]}
                </option>
              ))}
            </select>

            {(search ||
              statusFilter !== 'all' ||
              categoryFilter !== 'all' ||
              priorityFilter !== 'all') && (
              <button
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                  setCategoryFilter('all');
                  setPriorityFilter('all');
                }}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.resetFilters}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Cards Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center space-y-2">
          <Inbox className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400">{t.emptyList}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((issue) => {
            const loc = getLocalizedIssueText(issue, lang);
            return (
              <div
                key={issue.id}
                onClick={() => onSelectIssue(issue)}
                className="group bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-700 shadow-soft hover:shadow-card p-5 transition-all cursor-pointer flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-slate-900 dark:bg-sky-600 text-white">
                        {issue.ticket_code}
                      </span>
                      {issue.is_demo && <DemoBadge lang={lang} />}
                      <span className="text-xs text-slate-400 dark:text-slate-500">
                        {formatDateTime(issue.created_at, lang)}
                      </span>
                    </div>
                    <StatusBadge status={issue.status} lang={lang} />
                  </div>

                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-sky-700 dark:group-hover:text-sky-400 transition-colors leading-snug">
                    {loc.summary}
                  </h3>

                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {issue.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    <CategoryBadge category={issue.category} lang={lang} />
                    <PriorityBadge priority={issue.priority} lang={lang} />
                    {issue.duplicate_of_code && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                        <CopyCheck className="w-3 h-3" />
                        <span>{issue.duplicate_of_code}</span>
                      </span>
                    )}
                  </div>

                  {loc.adminComment && (
                    <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/70 px-3 py-2 flex items-start gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                      <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span className="line-clamp-2">{loc.adminComment}</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                      <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                      <span className="truncate">{loc.address}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                      {DEPARTMENT_BY_CATEGORY[issue.category]?.[lang] || issue.department}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpvote(issue.id);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950 hover:text-sky-700 dark:hover:text-sky-300 text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>{issue.upvotes}</span>
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onJumpToMap(issue);
                      }}
                      className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-900 dark:hover:bg-sky-600 hover:text-white text-slate-600 dark:text-slate-300 transition-colors"
                      title={t.viewOnMapBtn}
                      aria-label={t.viewOnMapBtn}
                    >
                      <Navigation className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
