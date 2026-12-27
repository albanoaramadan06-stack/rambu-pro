export type GeminiModelId = 'gemini-2.5-pro' | 'gemini-2.5-flash';

export interface ModelOption {
  id: GeminiModelId;
  label: string;
  shortLabel: string;
  description: string;
}

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    shortLabel: '2.5 Pro',
    description: 'Strongest reasoning and layout craft (default)',
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    shortLabel: '2.5 Flash',
    description: 'Fast turnaround for quick edits and iterations',
  },
];

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  default_model: GeminiModelId;
  created_at?: string;
  updated_at?: string;
}

export interface ProjectRecord {
  id: string;
  user_id: string;
  name: string;
  prompt: string;
  code_html: string;
  is_published: boolean;
  slug: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectVersionRecord {
  id: string;
  project_id: string;
  code_html: string;
  prompt: string;
  created_at: string;
}

export interface ChatMessageRecord {
  id: string;
  project_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  created_at: string;
}

export interface AppTemplate {
  id: string;
  title: string;
  category: string;
  summary: string;
  prompt: string;
  accent: string;
  previewKind: 'social' | 'wallet' | 'shop' | 'playstore' | 'chat' | 'business' | 'football';
}

export type AppRoute =
  | { page: 'dashboard' }
  | { page: 'templates' }
  | { page: 'builder'; projectId?: string }
  | { page: 'settings' }
  | { page: 'admin-payments' }
  | { page: 'public'; slug: string };

export interface ToastItem {
  id: string;
  message: string;
  kind: 'success' | 'error' | 'info';
}

export interface UserBillingRecord {
  user_id: string;
  email: string;
  proUntil: string | null;
  pro_code: string | null;
  gen_count_date: string;
  gen_count_today: number;
  updated_at?: string;
}

export type PaymentRequestStatus = 'pending' | 'approved' | 'rejected';

export interface PaymentRequestRecord {
  id: string;
  user_id: string;
  email: string;
  name: string;
  method: 'momo' | 'bank';
  phone: string;
  transaction_id: string;
  tx_key: string;
  amount: number;
  currency: string;
  plan: string;
  status: PaymentRequestStatus;
  auto_approved: boolean;
  matched_sms_id: string;
  pro_code: string;
  admin_note: string;
  created_at: string;
  updated_at: string;
}

export interface PaymentAccountRecord {
  id: string;
  method: 'momo' | 'bank';
  provider: string;
  account_name: string;
  account_number: string;
  currency: string;
  instructions: string;
  active: boolean;
  updated_at: string;
}

export interface SmsInboxRecord {
  id: string;
  method: 'momo' | 'bank' | 'unknown';
  provider: string;
  amount: number | null;
  currency: string;
  sender_name: string;
  sender_phone: string;
  transaction_id: string;
  tx_key: string;
  sms_date: string;
  raw_text: string;
  status: 'matched' | 'unmatched' | 'duplicate' | 'reviewed';
  matched_request_id: string;
  created_at: string;
}

export interface AppNotificationRecord {
  id: string;
  user_id: string;
  title: string;
  message: string;
  kind: 'payment_approved' | 'payment_rejected' | 'info';
  read: boolean;
  created_at: string;
}

export interface ProCodeRecord {
  code: string;
  duration_days: number;
  request_id: string;
  created_by: string;
  used: boolean;
  redeemed_by: string;
  created_at: string;
  used_at: string | null;
}

