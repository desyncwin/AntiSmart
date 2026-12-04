import React, { useCallback, useEffect, useState } from 'react';
import {
  Map,
  PlusCircle,
  ListChecks,
  BarChart3,
  Shield,
  Menu,
  X,
  Globe,
  Sparkles,
  Moon,
  Sun,
  Loader2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { api } from './api';
import {
  AdminSession,
  AnalyticsData,
  Issue,
  Language,
  ThemeMode,
  ToastMessage,
} from './types';
import { UI_TEXT } from './i18n';
import { MapView } from './components/MapView';
import { CreateIssueView } from './components/CreateIssueView';
import { RegistryView } from './components/RegistryView';
import { AnalyticsView } from './components/AnalyticsView';
import { AdminView } from './components/AdminView';
import { IssueDetailModal } from './components/IssueDetailModal';
import { ToastContainer } from './components/Toast';

type TabKey = 'map' | 'create' | 'registry' | 'analytics' | 'admin';

const LANG_STORAGE_KEY = 'antismart_lang';
const THEME_STORAGE_KEY = 'antismart_theme';
const ADMIN_STORAGE_KEY = 'antismart_admin_session';

export const App: React.FC = () => {
  const [lang, setLang] = useState<Language>(() => {
    try {
      return localStorage.getItem(LANG_STORAGE_KEY) === 'kz' ? 'kz' : 'ru';
    } catch {
      return 'ru';
    }
  });

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [activeTab, setActiveTab] = useState<TabKey>('map');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [issues, setIssues] = useState<Issue[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedIssue, setSelectedIssue] = useState<Issue | null>(null);
  const [focusedMapIssue, setFocusedMapIssue] = useState<Issue | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [adminSession, setAdminSession] = useState<AdminSession | null>(() => {
    try {
      const raw = localStorage.getItem(ADMIN_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as AdminSession) : null;
    } catch {
      return null;
    }
  });

  const t = UI_TEXT[lang];

  // Sync <html class="dark"> and colorScheme
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage quota errors
    }
  }, [theme]);

  // Sync <html lang> and document.title
  useEffect(() => {
    document.documentElement.lang = lang === 'kz' ? 'kk' : 'ru';
    document.title = UI_TEXT[lang].docTitle;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  const addToast = useCallback(
    (type: 'success' | 'error' | 'info', text: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const refreshData = useCallback(async () => {
    setLoadError(null);
    try {
      const [issuesRes, analyticsRes] = await Promise.all([
        api.getIssues(),
        api.getAnalytics(),
      ]);
      setIssues(issuesRes);
      setAnalytics(analyticsRes);
      setSelectedIssue((prev) =>
        prev ? issuesRes.find((i) => i.id === prev.id) || null : null
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const handleUpvote = async (id: number) => {
    try {
      const updated = await api.upvoteIssue(id, lang);
      setIssues((prev) => prev.map((i) => (i.id === id ? updated : i)));
      if (selectedIssue?.id === id) {
        setSelectedIssue(updated);
      }
      addToast('success', t.toastUpvoted);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Error');
    }
  };

  const handleIssueCreated = async (newIssue: Issue) => {
    setIssues((prev) => [newIssue, ...prev]);
    addToast('success', t.toastCreated.replace('{code}', newIssue.ticket_code));
    await refreshData();
  };

  const handleJumpToMap = (issue: Issue) => {
    setFocusedMapIssue(issue);
    setActiveTab('map');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenDuplicateById = (issueId: number) => {
    const found = issues.find((i) => i.id === issueId);
    if (found) {
      setSelectedIssue(found);
    }
  };

  const handleAdminLogin = (sess: AdminSession) => {
    setAdminSession(sess);
    localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(sess));
  };

  const handleAdminLogout = async () => {
    if (adminSession?.token) {
      await api.logoutAdmin(adminSession.token);
    }
    setAdminSession(null);
    localStorage.removeItem(ADMIN_STORAGE_KEY);
    addToast('info', t.toastAdminLoggedOut);
  };

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'map', label: t.navMap, icon: <Map className="w-4 h-4 shrink-0" /> },
    { key: 'create', label: t.navCreate, icon: <PlusCircle className="w-4 h-4 shrink-0" /> },
    {
      key: 'registry',
      label: t.navRegistry,
      icon: <ListChecks className="w-4 h-4 shrink-0" />,
    },
    {
      key: 'analytics',
      label: t.navAnalytics,
      icon: <BarChart3 className="w-4 h-4 shrink-0" />,
    },
    { key: 'admin', label: t.navAdmin, icon: <Shield className="w-4 h-4 shrink-0" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {/* Sticky Top SaaS Navbar */}
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <div
            onClick={() => setActiveTab('map')}
            className="flex items-center gap-3 cursor-pointer shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-600 to-blue-700 flex items-center justify-center text-white shadow-xs">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-lg tracking-tight text-slate-900 dark:text-slate-50 leading-none">
                  antismart
                </span>
                <span className="hidden sm:inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800">
                  {t.cityBadge}
                </span>
              </div>
              <p className="hidden xl:block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {t.slogan}
              </p>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-1 bg-slate-100/80 dark:bg-slate-800/90 p-1 rounded-xl border border-slate-200/60 dark:border-slate-700/70">
            {navItems.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => setActiveTab(item.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs xl:text-[13px] font-semibold whitespace-nowrap transition-all ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-xs border border-slate-200/70 dark:border-slate-700'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.key === 'admin' && adminSession && (
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Theme Switcher + Language Switcher + Mobile Hamburger */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Theme Toggle */}
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              title={theme === 'dark' ? t.themeToLight : t.themeToDark}
              aria-label={theme === 'dark' ? t.themeToLight : t.themeToDark}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-amber-300 hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            {/* Language Switcher */}
            <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700">
              <Globe className="w-3.5 h-3.5 text-slate-400 ml-2 mr-1 hidden sm:block" />
              <button
                type="button"
                onClick={() => setLang('ru')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                  lang === 'ru'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                РУС
              </button>
              <button
                type="button"
                onClick={() => setLang('kz')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                  lang === 'kz'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                ҚАЗ
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={t.toggleMenuLabel}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile & Tablet Drawer Navigation */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3 space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => {
                    setActiveTab(item.key);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold ${
                    active
                      ? 'bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.key === 'admin' && adminSession && (
                    <span className="w-2 h-2 rounded-full bg-emerald-500 ml-auto" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {loading ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-16 text-center flex flex-col items-center justify-center gap-3 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-sky-600" />
            <span>{t.loadingApp}</span>
          </div>
        ) : loadError ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-900/70 p-12 text-center space-y-4">
            <AlertCircle className="w-9 h-9 text-rose-500 mx-auto" />
            <p className="text-sm font-medium text-rose-700 dark:text-rose-300">
              {loadError}
            </p>
            <button
              onClick={() => {
                setLoading(true);
                refreshData();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t.retryBtn}</span>
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'map' && (
              <MapView
                issues={issues}
                lang={lang}
                theme={theme}
                focusedIssue={focusedMapIssue}
                onSelectIssue={setSelectedIssue}
                onUpvote={handleUpvote}
                onNavigateCreate={() => setActiveTab('create')}
                onNavigateAnalytics={() => setActiveTab('analytics')}
              />
            )}

            {activeTab === 'create' && (
              <CreateIssueView
                lang={lang}
                onIssueCreated={handleIssueCreated}
                onViewIssueOnMap={handleJumpToMap}
                onOpenExistingDuplicate={handleOpenDuplicateById}
              />
            )}

            {activeTab === 'registry' && (
              <RegistryView
                issues={issues}
                lang={lang}
                onSelectIssue={setSelectedIssue}
                onJumpToMap={handleJumpToMap}
                onUpvote={handleUpvote}
              />
            )}

            {activeTab === 'analytics' && (
              <AnalyticsView analytics={analytics} lang={lang} theme={theme} />
            )}

            {activeTab === 'admin' && (
              <AdminView
                issues={issues}
                analytics={analytics}
                lang={lang}
                session={adminSession}
                onLoginSuccess={handleAdminLogin}
                onLogout={handleAdminLogout}
                onIssuesMutated={refreshData}
                onNotify={addToast}
              />
            )}
          </>
        )}
      </main>

      {/* Honest Footer */}
      <footer className="bg-white dark:bg-slate-900 border-t border-slate-200/80 dark:border-slate-800 mt-8 transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div className="font-medium text-slate-700 dark:text-slate-200">
            <strong>antismart</strong> — «{t.slogan}»
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 max-w-2xl text-center sm:text-right">
            {t.disclaimer}
          </p>
        </div>
      </footer>

      {/* Issue Detail Modal */}
      <IssueDetailModal
        issue={selectedIssue}
        lang={lang}
        onClose={() => setSelectedIssue(null)}
        onUpvote={handleUpvote}
        onJumpToMap={
          activeTab !== 'map' ? (iss) => handleJumpToMap(iss) : undefined
        }
      />

      {/* SaaS Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} lang={lang} />
    </div>
  );
};

export default App;
