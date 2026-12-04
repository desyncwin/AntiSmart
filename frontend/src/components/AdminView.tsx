import React, { useMemo, useState } from 'react';
import {
  Lock,
  LogOut,
  Search,
  Download,
  SlidersHorizontal,
  X,
  Trash2,
  Check,
  Loader2,
  CopyCheck,
  KeyRound,
  ShieldCheck,
  FlaskConical,
} from 'lucide-react';
import { api } from '../api';
import {
  AdminSession,
  AnalyticsData,
  Issue,
  IssueCategory,
  IssuePriority,
  IssueStatus,
  Language,
} from '../types';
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
import { ConfirmModal } from './Toast';

interface AdminViewProps {
  issues: Issue[];
  analytics: AnalyticsData | null;
  lang: Language;
  session: AdminSession | null;
  onLoginSuccess: (session: AdminSession) => void;
  onLogout: () => void;
  onIssuesMutated: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AdminView: React.FC<AdminViewProps> = ({
  issues,
  analytics,
  lang,
  session,
  onLoginSuccess,
  onLogout,
  onIssuesMutated,
  onNotify,
}) => {
  const t = UI_TEXT[lang];

  // Login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Admin workspace state
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);

  // Editing modal state
  const [editingIssue, setEditingIssue] = useState<Issue | null>(null);
  const [editStatus, setEditStatus] = useState<IssueStatus>('new');
  const [editPriority, setEditPriority] = useState<IssuePriority>('medium');
  const [editCategory, setEditCategory] = useState<IssueCategory>('roads');
  const [editDept, setEditDept] = useState('');
  const [editComment, setEditComment] = useState('');
  const [savingId, setSavingId] = useState<number | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<Issue | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!username.trim() || !password) {
      setLoginError(t.errEmptyLogin);
      return;
    }
    setLoginLoading(true);
    try {
      const sess = await api.loginAdmin(username.trim(), password, lang);
      onLoginSuccess(sess);
      onNotify('success', t.toastAdminLoggedIn);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : t.errEmptyLogin);
    } finally {
      setLoginLoading(false);
    }
  };

  const filteredIssues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((i) => {
      if (statusFilter !== 'all' && i.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && i.category !== categoryFilter) return false;
      if (priorityFilter !== 'all' && i.priority !== priorityFilter) return false;
      if (onlyDuplicates && !i.duplicate_of_id) return false;
      if (!q) return true;
      const loc = getLocalizedIssueText(i, lang);
      return (
        i.ticket_code.toLowerCase().includes(q) ||
        loc.summary.toLowerCase().includes(q) ||
        i.ai_summary.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q) ||
        loc.address.toLowerCase().includes(q) ||
        i.address.toLowerCase().includes(q) ||
        i.department.toLowerCase().includes(q)
      );
    });
  }, [issues, search, statusFilter, categoryFilter, priorityFilter, onlyDuplicates, lang]);

  const openEditModal = (issue: Issue) => {
    const loc = getLocalizedIssueText(issue, lang);
    setEditingIssue(issue);
    setEditStatus(issue.status);
    setEditPriority(issue.priority);
    setEditCategory(issue.category);
    setEditDept(DEPARTMENT_BY_CATEGORY[issue.category]?.[lang] || issue.department);
    setEditComment(loc.adminComment || issue.admin_comment || '');
  };

  const handleQuickStatusChange = async (issue: Issue, nextStatus: IssueStatus) => {
    if (!session) return;
    setSavingId(issue.id);
    try {
      await api.updateIssueAdmin(issue.id, session.token, { status: nextStatus }, lang);
      await onIssuesMutated();
      onNotify('success', t.toastStatusUpdated.replace('{code}', issue.ticket_code));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Error');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !editingIssue) return;
    setSavingId(editingIssue.id);
    try {
      await api.updateIssueAdmin(
        editingIssue.id,
        session.token,
        {
          status: editStatus,
          priority: editPriority,
          category: editCategory,
          department: editDept,
          admin_comment: editComment,
        },
        lang
      );
      await onIssuesMutated();
      onNotify('success', t.toastIssueSaved.replace('{code}', editingIssue.ticket_code));
      setEditingIssue(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Error');
    } finally {
      setSavingId(null);
    }
  };

  const executeConfirmedDelete = async () => {
    if (!session || !confirmDeleteTarget) return;
    setSavingId(confirmDeleteTarget.id);
    try {
      await api.deleteIssueAdmin(confirmDeleteTarget.id, session.token, lang);
      await onIssuesMutated();
      onNotify('info', t.toastIssueDeleted);
      setConfirmDeleteTarget(null);
      setEditingIssue(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Error');
      setConfirmDeleteTarget(null);
    } finally {
      setSavingId(null);
    }
  };

  const exportCsv = () => {
    const headers = [...t.csvHeaders];
    const rows = filteredIssues.map((i) => {
      const loc = getLocalizedIssueText(i, lang);
      const dept = DEPARTMENT_BY_CATEGORY[i.category]?.[lang] || i.department;
      return [
        i.ticket_code,
        i.is_demo ? t.csvDemoType : t.csvUserType,
        STATUS_TEXT[i.status][lang],
        PRIORITY_TEXT[i.priority][lang],
        CATEGORY_TEXT[i.category][lang],
        `"${loc.summary.replace(/"/g, '""')}"`,
        `"${loc.address.replace(/"/g, '""')}"`,
        `"${dept.replace(/"/g, '""')}"`,
        String(i.upvotes),
        i.created_at,
      ];
    });
    const csvContent =
      '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `antismart-kyzylorda-${lang}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('success', t.toastCsvExported);
  };

  if (!session) {
    return (
      <div className="max-w-md mx-auto py-8">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-card p-6 sm:p-8 space-y-6 transition-colors">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/70 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
                {t.adminLoginTitle}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t.adminLoginSub}
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.loginLabel}
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t.loginPlaceholder}
                autoComplete="username"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.passwordLabel}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t.passwordPlaceholder}
                autoComplete="current-password"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              />
            </div>

            {loginError && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold bg-slate-900 dark:bg-sky-600 text-white hover:bg-slate-800 dark:hover:bg-sky-500 transition-colors disabled:opacity-60"
            >
              {loginLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-sky-400 dark:text-white" />
              )}
              <span>{t.loginBtn}</span>
            </button>
          </form>

          {/* Jury Demo Credentials Helper */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <span className="block font-semibold text-slate-700 dark:text-slate-200">
                {t.demoCredsHint}
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {t.demoCredsLine}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setUsername('admin');
                setPassword('admin123');
                setLoginError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900 border border-sky-200 dark:border-sky-800 transition-colors shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{t.fillDemoBtn}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Admin Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-soft p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/70 border border-sky-200 dark:border-sky-800 px-2.5 py-0.5 rounded-full mb-2">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>
              {t.adminRoleBadge} ({session.username})
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
            {t.adminTitle}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">{t.adminSub}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900 border border-sky-200 dark:border-sky-800 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>{t.exportCsv}</span>
          </button>

          <button
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.logoutBtn}</span>
          </button>
        </div>
      </div>

      {/* Compact Analytics Summary Strip */}
      {analytics && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 transition-colors">
            <div className="text-[11px] font-semibold uppercase text-slate-400 dark:text-slate-500">
              {t.kpiTotal}
            </div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-1">
              {analytics.total}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 transition-colors">
            <div className="text-[11px] font-semibold uppercase text-blue-600 dark:text-blue-400">
              {STATUS_TEXT.new[lang]}
            </div>
            <div className="text-2xl font-bold text-blue-700 dark:text-blue-300 mt-1">
              {analytics.new}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 transition-colors">
            <div className="text-[11px] font-semibold uppercase text-amber-600 dark:text-amber-400">
              {STATUS_TEXT.in_progress[lang]}
            </div>
            <div className="text-2xl font-bold text-amber-700 dark:text-amber-300 mt-1">
              {analytics.in_progress}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 transition-colors">
            <div className="text-[11px] font-semibold uppercase text-emerald-600 dark:text-emerald-400">
              {STATUS_TEXT.resolved[lang]}
            </div>
            <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">
              {analytics.resolved}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 transition-colors">
            <div className="text-[11px] font-semibold uppercase text-sky-600 dark:text-sky-400">
              {t.kpiProcessedRate}
            </div>
            <div className="text-2xl font-bold text-sky-700 dark:text-sky-300 mt-1">
              {analytics.processed_rate}%
            </div>
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-soft p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full pl-10 pr-4 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:border-sky-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label={t.filterStatus}
            className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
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
            className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 max-w-[210px]"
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
            className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          >
            <option value="all">{t.allPriorities}</option>
            {(Object.keys(PRIORITY_TEXT) as IssuePriority[]).map((pr) => (
              <option key={pr} value={pr}>
                {PRIORITY_TEXT[pr][lang]}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyDuplicates}
              onChange={(e) => setOnlyDuplicates(e.target.checked)}
              className="rounded text-sky-600"
            />
            <span>{t.duplicateBadge}</span>
          </label>
        </div>
      </div>

      {/* Admin Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-card overflow-hidden transition-colors">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-4">{t.colCode}</th>
                <th className="py-3.5 px-4">{t.colProblem}</th>
                <th className="py-3.5 px-4">{t.colCategory}</th>
                <th className="py-3.5 px-4">{t.colPriority}</th>
                <th className="py-3.5 px-4">{t.colStatus}</th>
                <th className="py-3.5 px-4 text-right">{t.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {filteredIssues.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-12 text-center text-slate-400 dark:text-slate-500"
                  >
                    {t.emptyList}
                  </td>
                </tr>
              ) : (
                filteredIssues.map((issue) => {
                  const loc = getLocalizedIssueText(issue, lang);
                  return (
                    <tr
                      key={issue.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                            {issue.ticket_code}
                          </span>
                          {issue.is_demo && <DemoBadge lang={lang} />}
                        </div>
                        <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                          {formatDateTime(issue.created_at, lang)}
                        </div>
                        {issue.duplicate_of_code && (
                          <span className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            <CopyCheck className="w-3 h-3" />
                            <span>{issue.duplicate_of_code}</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top max-w-xs">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                          {loc.summary}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {loc.address}
                        </div>
                        {loc.adminComment && (
                          <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1 line-clamp-1">
                            ✓ {loc.adminComment}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top max-w-[230px]">
                        <CategoryBadge category={issue.category} lang={lang} />
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                          {DEPARTMENT_BY_CATEGORY[issue.category]?.[lang] || issue.department}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <PriorityBadge priority={issue.priority} lang={lang} />
                      </td>

                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <select
                          value={issue.status}
                          disabled={savingId === issue.id}
                          onChange={(e) =>
                            handleQuickStatusChange(issue, e.target.value as IssueStatus)
                          }
                          aria-label={t.colStatus}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border focus:outline-none ${
                            issue.status === 'resolved'
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : issue.status === 'in_progress'
                              ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                              : 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                          }`}
                        >
                          {(Object.keys(STATUS_TEXT) as IssueStatus[]).map((st) => (
                            <option
                              key={st}
                              value={st}
                              className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                            >
                              {STATUS_TEXT[st][lang]}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        <button
                          onClick={() => openEditModal(issue)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-sky-600 text-white hover:bg-slate-800 dark:hover:bg-sky-500 transition-colors"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>{t.manageBtn}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Issue Modal */}
      {editingIssue && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          onClick={() => setEditingIssue(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto transition-colors"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-slate-900 dark:bg-sky-600 text-white">
                  {editingIssue.ticket_code}
                </span>
                <StatusBadge status={editStatus} lang={lang} />
                {editingIssue.is_demo && <DemoBadge lang={lang} />}
              </div>
              <button
                onClick={() => setEditingIssue(null)}
                aria-label={t.closeLabel}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="p-6 space-y-4">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-slate-100">
                  {getLocalizedIssueText(editingIssue, lang).summary}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 bg-slate-50 dark:bg-slate-800 p-3 rounded-xl border border-slate-100 dark:border-slate-700">
                  {editingIssue.description}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {t.colStatus}
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as IssueStatus)}
                    className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  >
                    {(Object.keys(STATUS_TEXT) as IssueStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {STATUS_TEXT[st][lang]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {t.colPriority}
                  </label>
                  <select
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as IssuePriority)}
                    className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  >
                    {(Object.keys(PRIORITY_TEXT) as IssuePriority[]).map((pr) => (
                      <option key={pr} value={pr}>
                        {PRIORITY_TEXT[pr][lang]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {t.filterCategory}
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value as IssueCategory;
                      setEditCategory(nextCat);
                      setEditDept(DEPARTMENT_BY_CATEGORY[nextCat][lang]);
                    }}
                    className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  >
                    {(Object.keys(CATEGORY_TEXT) as IssueCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_TEXT[cat][lang]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t.recommendedDept}
                </label>
                <input
                  type="text"
                  value={editDept}
                  onChange={(e) => setEditDept(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t.adminCommentLabel}
                </label>
                <textarea
                  rows={3}
                  value={editComment}
                  onChange={(e) => setEditComment(e.target.value)}
                  placeholder={t.adminCommentPlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                {editingIssue.is_demo ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-violet-700 dark:text-violet-300 max-w-xs">
                    <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.demoProtectedNote}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteTarget(editingIssue)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{t.deleteBtn}</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={savingId === editingIssue.id}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-sky-600 text-white hover:bg-sky-700 transition-colors disabled:opacity-60 ml-auto"
                >
                  {savingId === editingIssue.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  <span>
                    {savingId === editingIssue.id ? t.savingBtn : t.saveChangesBtn}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal for User-Created Issues */}
      <ConfirmModal
        open={Boolean(confirmDeleteTarget)}
        title={t.confirmDeleteTitle}
        description={t.confirmDeleteDesc.replace(
          '{code}',
          confirmDeleteTarget?.ticket_code || ''
        )}
        cancelLabel={t.confirmCancel}
        confirmLabel={t.confirmYesDelete}
        onCancel={() => setConfirmDeleteTarget(null)}
        onConfirm={executeConfirmedDelete}
        loading={savingId !== null}
      />
    </div>
  );
};
