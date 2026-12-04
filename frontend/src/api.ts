import {
  AIAnalyzeResult,
  AdminSession,
  AnalyticsData,
  Issue,
  IssueCategory,
  IssuePriority,
  IssueStatus,
  Language,
} from './types';

const API_BASE = '/api';
const DEFAULT_TIMEOUT_MS = 12000;

function getCurrentLang(): Language {
  try {
    return localStorage.getItem('antismart_lang') === 'kz' ? 'kz' : 'ru';
  } catch {
    return 'ru';
  }
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  const lang = getCurrentLang();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = new Headers(options.headers || {});
  if (!headers.has('Accept-Language')) {
    headers.set('Accept-Language', lang);
  }

  try {
    return await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        lang === 'kz'
          ? 'Сервердің жауап беру уақыты асып кетті. Қайталап көріңіз.'
          : 'Превышено время ожидания ответа сервера. Повторите попытку.'
      );
    }
    throw new Error(
      lang === 'kz'
        ? 'Желілік қате: сервермен байланыс орнатылмады.'
        : 'Ошибка сети: не удалось связаться с сервером.'
    );
  } finally {
    clearTimeout(timer);
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const lang = getCurrentLang();
    let msg =
      lang === 'kz' ? `Сервер қатесі (HTTP ${res.status})` : `Ошибка сервера (HTTP ${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) {
        if (typeof err.detail === 'string') {
          msg = err.detail;
        } else if (Array.isArray(err.detail)) {
          msg =
            lang === 'kz'
              ? 'Енгізілген деректерді тексеріңіз (валидация қатесі).'
              : 'Проверьте корректность введённых данных формы.';
        }
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  async getIssues(params?: {
    category?: string;
    status?: string;
    priority?: string;
    search?: string;
  }): Promise<Issue[]> {
    const query = new URLSearchParams();
    if (params?.category && params.category !== 'all') query.set('category', params.category);
    if (params?.status && params.status !== 'all') query.set('status', params.status);
    if (params?.priority && params.priority !== 'all') query.set('priority', params.priority);
    if (params?.search?.trim()) query.set('search', params.search.trim());
    const qs = query.toString();
    const res = await fetchWithTimeout(`${API_BASE}/issues${qs ? `?${qs}` : ''}`);
    return handleResponse<Issue[]>(res);
  },

  async getAnalytics(): Promise<AnalyticsData> {
    const res = await fetchWithTimeout(`${API_BASE}/analytics`);
    return handleResponse<AnalyticsData>(res);
  },

  async analyzeWithAI(payload: {
    description: string;
    latitude?: number;
    longitude?: number;
    lang: Language;
  }): Promise<AIAnalyzeResult> {
    const res = await fetchWithTimeout(`${API_BASE}/ai/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept-Language': payload.lang,
      },
      body: JSON.stringify(payload),
    });
    return handleResponse<AIAnalyzeResult>(res);
  },

  async createIssue(payload: {
    description: string;
    latitude: number;
    longitude: number;
    address: string;
    district?: string;
    photo_base64?: string | null;
    photo_url?: string | null;
    reporter_name?: string;
    reporter_contact?: string;
    lang: Language;
  }): Promise<Issue> {
    const res = await fetchWithTimeout(`${API_BASE}/issues`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept-Language': payload.lang,
      },
      body: JSON.stringify(payload),
    });
    return handleResponse<Issue>(res);
  },

  async upvoteIssue(id: number, lang?: Language): Promise<Issue> {
    const res = await fetchWithTimeout(`${API_BASE}/issues/${id}/upvote`, {
      method: 'POST',
      headers: lang ? { 'Accept-Language': lang } : undefined,
    });
    return handleResponse<Issue>(res);
  },

  async loginAdmin(username: string, password: string, lang: Language): Promise<AdminSession> {
    const res = await fetchWithTimeout(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept-Language': lang,
      },
      body: JSON.stringify({ username, password }),
    });
    return handleResponse<AdminSession>(res);
  },

  async logoutAdmin(token: string): Promise<void> {
    try {
      await fetchWithTimeout(`${API_BASE}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // client still clears session locally
    }
  },

  async updateIssueAdmin(
    id: number,
    token: string,
    payload: {
      status?: IssueStatus;
      priority?: IssuePriority;
      category?: IssueCategory;
      department?: string;
      admin_comment?: string;
    },
    lang?: Language
  ): Promise<Issue> {
    const res = await fetchWithTimeout(`${API_BASE}/issues/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(lang ? { 'Accept-Language': lang } : {}),
      },
      body: JSON.stringify(payload),
    });
    return handleResponse<Issue>(res);
  },

  async deleteIssueAdmin(id: number, token: string, lang?: Language): Promise<void> {
    const res = await fetchWithTimeout(`${API_BASE}/issues/${id}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(lang ? { 'Accept-Language': lang } : {}),
      },
    });
    await handleResponse<{ deleted: boolean }>(res);
  },
};
