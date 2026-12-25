// Thin typed fetch layer over the server API. All calls are same-origin
// (Vite dev proxy in development, the Express static server in production).

export interface Hypothesis {
  id: number;
  status: string;
  statement: string;
  rationale: string | null;
  domain: string | null;
  niche: string | null;
  seed_refs: string | null;
  score_novelty: number | null;
  score_value: number | null;
  score_feasibility: number | null;
  score_surprise: number | null;
  score_taste: number | null;
  disposition: string | null;
  grounding_note: string | null;
  win_note: string | null;
  thread_id: number | null;
  created_at: string;
}

export interface Thread {
  id: number;
  title: string;
  summary: string | null;
  status: 'open' | 'deepening' | 'dormant' | 'closed';
  depth: number;
  created_at: string;
  last_deepened_at: string | null;
}

export interface ThreadDetail extends Thread {
  chain: Hypothesis[];
}

export interface Source {
  id: number;
  kind: string;
  name: string;
  config: string;
  enabled: number;
  last_run_at: string | null;
}

export interface Run {
  id: number;
  stage: string;
  started_at: string;
  finished_at: string | null;
  ok: number | null;
  counts: string;
  llm_requests: number;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  error: string | null;
}

export interface Balance {
  total: number;
  categories: Record<string, number>;
  successRate: number;
  nuggetRate: number;
  llmRequests: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  cycles: number;
}

export interface Health {
  ok: boolean;
  version: string;
  provider: {
    configured: boolean;
    baseUrl?: string;
    models?: Record<string, string>;
    dailyRequestCap?: number;
    dailyTokenCap?: number;
    pricingConfigured?: boolean;
  };
  today: { requests: number; tokens: number; costMeasured: number; costPriced: number };
  maxThreadDepth: number;
  sourceCount: number;
  openProvocations: number;
  totalHypotheses: number;
}

const TOKEN_KEY = 'loomwerk_token';

// The server asks for LOOMWERK_TOKEN with a 401. The dashboard sends several
// requests at once; only the first of them prompts, the rest see the new value.
function askForToken(used: string | null): void {
  if (localStorage.getItem(TOKEN_KEY) !== used) return;
  const token = window.prompt('This Loomwerk server requires its API token (LOOMWERK_TOKEN):')?.trim();
  if (token) localStorage.setItem(TOKEN_KEY, token);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const send = () => {
    const token = localStorage.getItem(TOKEN_KEY);
    return fetch(`/api${path}`, {
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...init,
    });
  };
  const used = localStorage.getItem(TOKEN_KEY);
  let res = await send();
  if (res.status === 401) {
    askForToken(used);
    res = await send();
  }
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) msg = body.error;
    } catch {
      // keep the status text
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => request<Health>('/health'),
  provocations: () => request<Hypothesis[]>('/hypotheses?status=provocation'),
  react: (id: number, signal: string, note?: string) =>
    request<{ hypothesis: Hypothesis; actionId?: number; threadId?: number }>(`/hypotheses/${id}/react`, {
      method: 'POST',
      body: JSON.stringify({ signal, note }),
    }),
  threads: () => request<Thread[]>('/threads'),
  threadDetail: (id: number) => request<ThreadDetail>(`/threads/${id}`),
  balance: () => request<Balance>('/balance'),
  sources: () => request<Source[]>('/sources'),
  addSource: (kind: string, name: string, config: Record<string, unknown>) =>
    request<Source>('/sources', { method: 'POST', body: JSON.stringify({ kind, name, config }) }),
  toggleSource: (id: number, enabled: boolean) =>
    request<Source>(`/sources/${id}`, { method: 'PATCH', body: JSON.stringify({ enabled }) }),
  deleteSource: (id: number) => request<{ ok: boolean }>(`/sources/${id}`, { method: 'DELETE' }),
  runs: () => request<Run[]>('/runs'),
  startCycle: () => request<{ started: boolean }>('/engine/cycle', { method: 'POST' }),
};
