export type Language = 'ru' | 'kz';

export type ThemeMode = 'light' | 'dark';

export type IssueCategory =
  | 'roads'
  | 'water'
  | 'electricity'
  | 'waste'
  | 'safety'
  | 'landscaping';

export type IssuePriority = 'low' | 'medium' | 'high' | 'critical';

export type IssueStatus = 'new' | 'in_progress' | 'resolved';

export interface Issue {
  id: number;
  ticket_code: string;
  description: string;
  ai_summary: string;
  category: IssueCategory;
  priority: IssuePriority;
  status: IssueStatus;
  department: string;
  ai_confidence: number;
  ai_provider: string;
  is_demo: boolean;
  duplicate_of_id: number | null;
  duplicate_of_code: string | null;
  duplicate_score: number;
  latitude: number;
  longitude: number;
  address: string;
  district: string;
  photo_url: string | null;
  reporter_name: string | null;
  reporter_contact: string | null;
  admin_comment: string | null;
  upvotes: number;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface DuplicateCandidate {
  id: number;
  ticket_code: string;
  ai_summary: string;
  category: IssueCategory;
  priority: IssuePriority;
  status: IssueStatus;
  address: string;
  distance_meters: number;
  similarity: number;
}

export interface AIAnalyzeResult {
  category: IssueCategory;
  priority: IssuePriority;
  ai_summary: string;
  department: string;
  department_kz: string;
  confidence: number;
  provider: string;
  is_llm: boolean;
  fallback_used: boolean;
  fallback_reason: string | null;
  detected_language: string;
  reasoning: string[];
  duplicates: DuplicateCandidate[];
}

export interface AnalyticsData {
  total: number;
  demo_count: number;
  user_count: number;
  open: number;
  new: number;
  in_progress: number;
  resolved: number;
  critical_open: number;
  duplicates_detected: number;
  processed_rate: number;
  resolved_rate: number;
  by_category: Array<{
    category: IssueCategory;
    count: number;
    resolved: number;
    open: number;
  }>;
  by_priority: Array<{
    priority: IssuePriority;
    count: number;
  }>;
  daily_trend: Array<{
    date: string;
    iso_date: string;
    created: number;
    resolved: number;
  }>;
}

export interface AdminSession {
  token: string;
  username: string;
  full_name: string;
  role: string;
  expires_at?: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}
