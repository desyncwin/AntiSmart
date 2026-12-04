import React, { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  Filter,
  RotateCcw,
  MapPin,
  Plus,
  BarChart3,
  ThumbsUp,
  ArrowUpRight,
  Layers,
  FlaskConical,
} from 'lucide-react';
import { Issue, IssueCategory, IssuePriority, IssueStatus, Language, ThemeMode } from '../types';
import {
  CATEGORY_TEXT,
  KYZYLORDA_CENTER,
  PRIORITY_TEXT,
  STATUS_TEXT,
  UI_TEXT,
  formatDateTime,
  getLocalizedIssueText,
} from '../i18n';
import {
  CategoryBadge,
  DemoBadge,
  PRIORITY_COLORS,
  PriorityBadge,
  StatusBadge,
} from './Badges';

interface MapViewProps {
  issues: Issue[];
  lang: Language;
  theme: ThemeMode;
  focusedIssue: Issue | null;
  onSelectIssue: (issue: Issue) => void;
  onUpvote: (id: number) => void;
  onNavigateCreate: () => void;
  onNavigateAnalytics: () => void;
}

const CATEGORY_SVG_PATHS: Record<IssueCategory, string> = {
  roads:
    '<path d="M4 19L8 5M20 19L16 5M12 6v2m0 4v2m0 4v2" stroke="white" stroke-width="2.1" stroke-linecap="round"/>',
  water:
    '<path d="M12 3.5C12 3.5 6 10.2 6 14.5a6 6 0 0 0 12 0C18 10.2 12 3.5 12 3.5Z" stroke="white" stroke-width="2" fill="none"/>',
  electricity:
    '<path d="M13 2L4.5 13.5H11L10 22L19.5 10.5H13L13 2Z" stroke="white" stroke-width="1.9" stroke-linejoin="round" fill="none"/>',
  waste:
    '<path d="M4 7h16M9 7V4h6v3m-8 0l1 13h8l1-13" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  safety:
    '<path d="M12 3l8 4v5c0 5-3.5 8.5-8 9.8C7.5 20.5 4 17 4 12V7l8-4zm0 5v4m0 4h.01" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  landscaping:
    '<path d="M12 21v-5m0 0l-4-4a5 5 0 1 1 8 0l-4 4z" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
};

function createIssueMarkerIcon(
  category: IssueCategory,
  priority: IssuePriority,
  status: IssueStatus,
  isSelected: boolean,
  isDark: boolean
): L.DivIcon {
  const color = status === 'resolved' ? '#10b981' : PRIORITY_COLORS[priority].hex;
  const size = isSelected ? 42 : 36;
  const borderCol = isDark ? '#f8fafc' : '#ffffff';
  const shadow = isDark
    ? '0 6px 16px rgba(0,0,0,0.65), 0 0 0 2px rgba(15,23,42,0.85)'
    : '0 6px 14px rgba(15,23,42,0.25)';
  const pulseClass =
    priority === 'critical' && status !== 'resolved' ? 'marker-critical-pulse' : '';

  const html = `
    <div class="relative flex items-center justify-center ${pulseClass}" style="width:${size}px;height:${size}px;">
      <div style="
        width:${size}px;
        height:${size}px;
        background:${color};
        border:2.5px solid ${borderCol};
        border-radius:9999px;
        box-shadow:${shadow};
        display:flex;
        align-items:center;
        justify-content:center;
        transition:transform 0.15s ease;
      ">
        <svg viewBox="0 0 24 24" width="${isSelected ? 20 : 17}" height="${isSelected ? 20 : 17}">
          ${CATEGORY_SVG_PATHS[category]}
        </svg>
      </div>
    </div>
  `;

  return L.divIcon({
    html,
    className: 'custom-antismart-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

const FlyToFocused: React.FC<{ issue: Issue | null }> = ({ issue }) => {
  const map = useMap();
  useEffect(() => {
    if (issue) {
      map.flyTo([issue.latitude, issue.longitude], 15, { duration: 0.85 });
    }
  }, [issue, map]);
  return null;
};

export const MapView: React.FC<MapViewProps> = ({
  issues,
  lang,
  theme,
  focusedIssue,
  onSelectIssue,
  onUpvote,
  onNavigateCreate,
  onNavigateAnalytics,
}) => {
  const t = UI_TEXT[lang];
  const isDark = theme === 'dark';

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [activeId, setActiveId] = useState<number | null>(focusedIssue?.id ?? null);

  useEffect(() => {
    if (focusedIssue) {
      setActiveId(focusedIssue.id);
    }
  }, [focusedIssue]);

  const filteredIssues = useMemo(() => {
    return issues.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && item.priority !== priorityFilter) return false;
      return true;
    });
  }, [issues, categoryFilter, statusFilter, priorityFilter]);

  const activeIssueObj = useMemo(
    () => filteredIssues.find((i) => i.id === activeId) || focusedIssue,
    [filteredIssues, activeId, focusedIssue]
  );

  const hasFilters =
    categoryFilter !== 'all' || statusFilter !== 'all' || priorityFilter !== 'all';

  return (
    <div className="space-y-5">
      {/* Compact Hero Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-soft p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5 transition-colors">
        <div className="max-w-2xl space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-50 dark:bg-sky-950/70 border border-sky-200/80 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-sky-500 animate-pulse" />
            <span>{t.regionBadge}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            {t.heroTitle}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.heroSub}
          </p>
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 pt-0.5">
            <FlaskConical className="w-3.5 h-3.5 text-violet-500 shrink-0" />
            <span>{t.demoDatasetBanner}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            onClick={onNavigateCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-sky-600 text-white hover:bg-sky-700 shadow-xs transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>{t.ctaReport}</span>
          </button>
          <button
            onClick={onNavigateAnalytics}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-all"
          >
            <BarChart3 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>{t.ctaViewAnalytics}</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-soft p-3.5 sm:p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 transition-colors">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 overflow-x-auto">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0 mr-0.5">
            <Filter className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label={t.filterCategory}
            className="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 max-w-[210px]"
          >
            <option value="all">{t.allCategories}</option>
            {(Object.keys(CATEGORY_TEXT) as IssueCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_TEXT[cat][lang]}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label={t.filterStatus}
            className="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
          >
            <option value="all">{t.allStatuses}</option>
            {(Object.keys(STATUS_TEXT) as IssueStatus[]).map((st) => (
              <option key={st} value={st}>
                {STATUS_TEXT[st][lang]}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label={t.filterPriority}
            className="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
          >
            <option value="all">{t.allPriorities}</option>
            {(Object.keys(PRIORITY_TEXT) as IssuePriority[]).map((pr) => (
              <option key={pr} value={pr}>
                {PRIORITY_TEXT[pr][lang]}
              </option>
            ))}
          </select>

          {hasFilters && (
            <button
              onClick={() => {
                setCategoryFilter('all');
                setStatusFilter('all');
                setPriorityFilter('all');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.resetFilters}</span>
            </button>
          )}
        </div>

        {/* Counter & Priority Legend */}
        <div className="flex flex-wrap items-center justify-between xl:justify-end gap-3 pt-2 xl:pt-0 border-t xl:border-t-0 border-slate-100 dark:border-slate-800">
          <div className="hidden sm:flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
            <span>{t.priorityLegend}</span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600" />
              {PRIORITY_TEXT.critical[lang]}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              {PRIORITY_TEXT.high[lang]}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
              {PRIORITY_TEXT.medium[lang]}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              {STATUS_TEXT.resolved[lang]}
            </span>
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-sky-600 text-white text-xs font-semibold">
            <Layers className="w-3.5 h-3.5 text-sky-300 dark:text-white" />
            <span>
              {t.shownIssues}: <strong>{filteredIssues.length}</strong> {t.ofTotal}{' '}
              {issues.length}
            </span>
          </div>
        </div>
      </div>

      {/* Main Split Map + Live Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Map Container */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-card overflow-hidden h-[460px] sm:h-[560px] relative">
          <MapContainer
            center={KYZYLORDA_CENTER}
            zoom={13}
            scrollWheelZoom={true}
            className="w-full h-full"
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <FlyToFocused issue={activeIssueObj} />

            {filteredIssues.map((issue) => {
              const loc = getLocalizedIssueText(issue, lang);
              return (
                <Marker
                  key={issue.id}
                  position={[issue.latitude, issue.longitude]}
                  icon={createIssueMarkerIcon(
                    issue.category,
                    issue.priority,
                    issue.status,
                    activeId === issue.id,
                    isDark
                  )}
                  eventHandlers={{
                    click: () => setActiveId(issue.id),
                  }}
                >
                  <Popup>
                    <div className="p-3.5 space-y-2.5 font-sans bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-900 dark:bg-sky-600 text-white">
                            {issue.ticket_code}
                          </span>
                          {issue.is_demo && <DemoBadge lang={lang} />}
                        </div>
                        <StatusBadge status={issue.status} lang={lang} />
                      </div>

                      {issue.photo_url && (
                        <img
                          src={issue.photo_url}
                          alt={loc.summary}
                          className="w-full h-28 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                        />
                      )}

                      <div className="font-semibold text-sm text-slate-900 dark:text-slate-50 leading-snug">
                        {loc.summary}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <CategoryBadge category={issue.category} lang={lang} />
                        <PriorityBadge priority={issue.priority} lang={lang} />
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                        <span className="truncate">{loc.address}</span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <button
                          onClick={() => onUpvote(issue.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950 hover:text-sky-700 dark:hover:text-sky-300 text-slate-700 dark:text-slate-200 transition-colors"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          <span>{issue.upvotes}</span>
                        </button>

                        <button
                          onClick={() => onSelectIssue(issue)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700 transition-colors"
                        >
                          <span>{t.openCard}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </Popup>
                </Marker>
              );
            })}
          </MapContainer>
        </div>

        {/* Side Interactive Issue List */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-card flex flex-col h-[460px] sm:h-[560px] transition-colors">
          <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
              {t.mapListTitle}
            </span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300">
              {filteredIssues.length}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredIssues.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400 dark:text-slate-500">
                {t.emptyList}
              </div>
            ) : (
              filteredIssues.map((issue) => {
                const isSelected = activeId === issue.id;
                const loc = getLocalizedIssueText(issue, lang);
                return (
                  <div
                    key={issue.id}
                    onClick={() => setActiveId(issue.id)}
                    className={`p-4 cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                      isSelected
                        ? 'bg-sky-50/60 dark:bg-sky-950/40 border-l-4 border-l-sky-600 dark:border-l-sky-400'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {issue.ticket_code}
                        </span>
                        {issue.is_demo && <DemoBadge lang={lang} />}
                      </div>
                      <StatusBadge status={issue.status} lang={lang} />
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                      {loc.summary}
                    </h4>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <PriorityBadge priority={issue.priority} lang={lang} />
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectIssue(issue);
                        }}
                        className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:text-sky-800 dark:hover:text-sky-300 inline-flex items-center gap-0.5 shrink-0"
                      >
                        <span>{t.openCard}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 gap-2">
                      <span className="truncate">{loc.address}</span>
                      <span className="shrink-0">{formatDateTime(issue.created_at, lang)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
