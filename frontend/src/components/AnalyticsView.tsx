import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  FileText,
  AlertCircle,
  CheckCircle2,
  Activity,
  ShieldAlert,
  CopyCheck,
  FlaskConical,
  Loader2,
} from 'lucide-react';
import { AnalyticsData, Language, ThemeMode } from '../types';
import { CATEGORY_TEXT, PRIORITY_TEXT, UI_TEXT } from '../i18n';
import { PRIORITY_COLORS } from './Badges';

interface AnalyticsViewProps {
  analytics: AnalyticsData | null;
  lang: Language;
  theme: ThemeMode;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ analytics, lang, theme }) => {
  const t = UI_TEXT[lang];
  const isDark = theme === 'dark';

  if (!analytics) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-14 text-center flex flex-col items-center justify-center gap-3 text-sm text-slate-500 dark:text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-sky-600" />
        <span>{t.loadingAnalytics}</span>
      </div>
    );
  }

  const categoryChartData = analytics.by_category.map((c) => ({
    name: CATEGORY_TEXT[c.category][lang],
    open: c.open,
    resolved: c.resolved,
    total: c.count,
  }));

  const priorityChartData = analytics.by_priority.map((p) => ({
    name: PRIORITY_TEXT[p.priority][lang],
    value: p.count,
    color: isDark ? PRIORITY_COLORS[p.priority].darkHex : PRIORITY_COLORS[p.priority].hex,
  }));

  const gridColor = isDark ? '#1e293b' : '#f1f5f9';
  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const categoryLabelColor = isDark ? '#e2e8f0' : '#334155';
  const axisLineColor = isDark ? '#334155' : '#e2e8f0';
  const tooltipStyle = {
    borderRadius: '12px',
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`,
    color: isDark ? '#f8fafc' : '#0f172a',
    boxShadow: isDark
      ? '0 10px 28px rgba(2,6,23,0.75)'
      : '0 8px 24px rgba(15,23,42,0.08)',
    fontSize: '12px',
  };

  const openSubText = t.kpiOpenSub
    .replace('{new}', String(analytics.new))
    .replace('{inProgress}', String(analytics.in_progress));

  const resolvedSubText = t.kpiResolvedSub.replace(
    '{rate}',
    String(analytics.resolved_rate)
  );

  const demoBreakdownText = t.demoRecordsBreakdown
    .replace('{demo}', String(analytics.demo_count))
    .replace('{user}', String(analytics.user_count));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-soft p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
            {t.analyticsTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.analyticsSub}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800/80 text-xs font-semibold text-violet-700 dark:text-violet-300">
            <FlaskConical className="w-4 h-4 shrink-0" />
            <span>{demoBreakdownText}</span>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/80 text-xs font-semibold text-rose-700 dark:text-rose-300">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              {t.criticalOpenLabel} <strong>{analytics.critical_open}</strong>
            </span>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/80 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <CopyCheck className="w-4 h-4 shrink-0" />
            <span>
              {t.duplicatesCountLabel} <strong>{analytics.duplicates_detected}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-soft p-5 flex items-start justify-between gap-3 transition-colors">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {t.kpiTotal}
            </span>
            <div className="mt-2 text-3xl font-bold text-slate-900 dark:text-slate-50">
              {analytics.total}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.kpiTotalSub}
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-sky-50 dark:bg-sky-950/70 border border-sky-100 dark:border-sky-800 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
            <FileText className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-soft p-5 flex items-start justify-between gap-3 transition-colors">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {t.kpiOpen}
            </span>
            <div className="mt-2 text-3xl font-bold text-amber-600 dark:text-amber-400">
              {analytics.open}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {openSubText}
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/70 border border-amber-100 dark:border-amber-800 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-soft p-5 flex items-start justify-between gap-3 transition-colors">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {t.kpiResolved}
            </span>
            <div className="mt-2 text-3xl font-bold text-emerald-600 dark:text-emerald-400">
              {analytics.resolved}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {resolvedSubText}
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-100 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-soft p-5 flex flex-col justify-between transition-colors">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {t.kpiProcessedRate}
              </span>
              <div className="mt-2 text-3xl font-bold text-sky-600 dark:text-sky-400">
                {analytics.processed_rate}%
              </div>
            </div>
            <div className="w-11 h-11 rounded-xl bg-sky-50 dark:bg-sky-950/70 border border-sky-100 dark:border-sky-800 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
              <Activity className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-500"
              style={{ width: `${Math.min(100, analytics.processed_rate)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Charts Row 1: 7-Day Dynamics + Priority Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-card p-5 sm:p-6 transition-colors">
          <div className="mb-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t.chart7Days}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.chart7DaysSub}
            </p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={analytics.daily_trend}
                margin={{ top: 10, right: 16, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="colorCreated" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={isDark ? 0.42 : 0.28} />
                    <stop offset="95%" stopColor="#0284c7" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="colorResolved" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#34d399" stopOpacity={isDark ? 0.42 : 0.28} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 12, fill: axisTickColor }}
                  axisLine={{ stroke: axisLineColor }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: axisTickColor }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend
                  wrapperStyle={{
                    fontSize: '12px',
                    paddingTop: '8px',
                    color: axisTickColor,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="created"
                  name={t.seriesCreated}
                  stroke={isDark ? '#38bdf8' : '#0284c7'}
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#colorCreated)"
                />
                <Area
                  type="monotone"
                  dataKey="resolved"
                  name={t.seriesResolved}
                  stroke={isDark ? '#34d399' : '#10b981'}
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#colorResolved)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-card p-5 sm:p-6 transition-colors">
          <div className="mb-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t.chartPriorities}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.chartPrioritiesSub}
            </p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={priorityChartData}
                  cx="50%"
                  cy="45%"
                  innerRadius={56}
                  outerRadius={86}
                  paddingAngle={3}
                  stroke={isDark ? '#0f172a' : '#ffffff'}
                  strokeWidth={2}
                  dataKey="value"
                >
                  {priorityChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px', color: axisTickColor }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Category Distribution BarChart */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-card p-5 sm:p-6 transition-colors">
        <div className="mb-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t.chartCategories}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t.chartCategoriesSub}
          </p>
        </div>
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={categoryChartData}
              layout="vertical"
              margin={{ top: 5, right: 20, left: 8, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
              <XAxis
                type="number"
                allowDecimals={false}
                tick={{ fontSize: 12, fill: axisTickColor }}
                axisLine={{ stroke: axisLineColor }}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={175}
                tick={{ fontSize: 11, fill: categoryLabelColor, fontWeight: 500 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: '12px', color: axisTickColor }} />
              <Bar
                dataKey="open"
                name={t.seriesOpen}
                stackId="a"
                fill={isDark ? '#38bdf8' : '#0ea5e9'}
                radius={[0, 0, 0, 0]}
                barSize={22}
              />
              <Bar
                dataKey="resolved"
                name={t.seriesResolved}
                stackId="a"
                fill={isDark ? '#34d399' : '#10b981'}
                radius={[0, 6, 6, 0]}
                barSize={22}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
