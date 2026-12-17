/**
 * Persistence + generation access for the builder.
 *
 * Every call goes through the owner-checked workspace API: the server resolves
 * who is asking from the login token, or from this browser's guest key, so the
 * client can never read or write another owner's data. Public apps stay readable.
 */
import { client } from './api';
import type { AppSpec, SpecPlan } from './spec';

const OWNER_STORAGE_KEY = 'atoms-demo-owner-key';
const API_ROOT = '/api/v1/workspace';

export interface AppRecord {
  id: number;
  title: string;
  tagline: string;
  slug: string;
  prompt: string;
  spec: string;
  kind: string;
  version: number;
  favorite: boolean;
  is_public: boolean;
  model: string;
  created_at?: string;
  updated_at?: string;
  is_mine?: boolean;
}

export interface AppVersionRecord {
  id: number;
  app_id: number;
  version: number;
  spec: string;
  instruction: string;
  created_at?: string;
}

let accountKey: string | null = null;

/** Logged-in users own data by account id, so it follows them to any device. */
export function setAccountOwner(userId: string | null) {
  accountKey = userId ? `user_${userId}` : null;
}

export function isAccountOwner() {
  return accountKey !== null;
}

/** Guest workspace key, kept in this browser only. */
export function getGuestKey(): string {
  if (typeof window === 'undefined') return 'server';
  let key = window.localStorage.getItem(OWNER_STORAGE_KEY);
  if (!key || !/^ws_[A-Za-z0-9]{6,64}$/.test(key)) {
    key = `ws_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    window.localStorage.setItem(OWNER_STORAGE_KEY, key);
  }
  return key;
}

export function getOwnerKey(): string {
  return accountKey ?? getGuestKey();
}

/** Identity header the server uses when the caller is not signed in. */
function call<T>(url: string, method: string, data?: Record<string, unknown>, timeoutMs?: number) {
  return client.apiCall
    .invoke({
      url,
      method,
      ...(data ? { data } : {}),
      options: {
        headers: { 'X-Guest-Key': getGuestKey() },
        ...(timeoutMs ? { timeout: timeoutMs } : {}),
      },
    })
    .then((response) => (response as { data: T }).data);
}

export function parseSpec(record: Pick<AppRecord, 'spec'> | null | undefined): AppSpec | null {
  if (!record?.spec) return null;
  try {
    return JSON.parse(record.spec) as AppSpec;
  } catch {
    return null;
  }
}

export const appsApi = {
  listMine: () => call<{ items: AppRecord[] }>(`${API_ROOT}/apps?scope=mine`, 'GET'),
  listPublic: () => call<{ items: AppRecord[] }>(`${API_ROOT}/apps?scope=public&limit=60`, 'GET'),
  get: (id: number) => call<AppRecord>(`${API_ROOT}/apps/${id}`, 'GET'),
  bySlug: (slug: string) =>
    call<AppRecord>(`${API_ROOT}/apps/by-slug/${encodeURIComponent(slug)}`, 'GET').catch(() => null),
  create: (data: Partial<AppRecord>) => call<AppRecord>(`${API_ROOT}/apps`, 'POST', data),
  update: (id: number, data: Partial<AppRecord>) => call<AppRecord>(`${API_ROOT}/apps/${id}`, 'PUT', data),
  remove: (id: number) => call<{ id: number }>(`${API_ROOT}/apps/${id}`, 'DELETE'),
};

export const versionsApi = {
  listForApp: (appId: number) =>
    call<{ items: AppVersionRecord[] }>(`${API_ROOT}/apps/${appId}/versions`, 'GET').then(
      (result) => result.items ?? [],
    ),
  commit: (id: number, version: number, spec: import('./spec').AppSpec, instruction: string) =>
    call<AppRecord & {revision: AppVersionRecord}>(`${API_ROOT}/apps/${id}`, 'PUT', {
      version, spec: JSON.stringify(spec), instruction: instruction.slice(0, 600),
      title: spec.title, tagline: spec.tagline, kind: spec.kind, model: spec.model ?? '',
    }),
};

export interface SavedInputState {
  id: number;
  values: Record<string, number>;
  method: string | null;
}

interface InputStateResponse {
  item: { id: number; values: string; method: string | null } | null;
}

export type Progress = {time:number; state:Record<string,unknown>; revision?:string; dirty?:boolean};
export const progressApi = {
  async load(id:number):Promise<Progress|null>{
    const {item}=await call<InputStateResponse>(`${API_ROOT}/apps/${id}/inputs`,'GET');
    if (item === null) return null;
    if (item.method !== 'react') throw Error('进度类型不符');
    const {time,state,revision='legacy'} = JSON.parse(item.values);
    if (!state || typeof state !== 'object' || typeof revision !== 'string') throw Error('进度读取失败');
    return {time,state,revision};
  },
  async save(id:number, {time,state}:Progress, expected_revision:string) {
    const result = await call<{revision:string}>(`${API_ROOT}/apps/${id}/inputs`,'PUT',{
      values:{time,state}, method:'react', expected_revision,
    });
    if (!result.revision) throw Error('未确认保存结果');
    return result.revision;
  },
};
export interface Blueprint { title:string; summary:string; checks:string[] }
export const studio = {
  plan:(prompt:string)=>call<Blueprint>('/api/v1/studio/plan','POST',{prompt},30000),
  build:(data:Record<string,unknown>)=>call<{title:string;tagline:string;source:string;steps:import('./spec').Trial[]}>('/api/v1/studio/build','POST',data,90000),
};

export const inputStatesApi = {
  /** Latest saved inputs for this app in the current workspace. */
  load: async (appId: number): Promise<SavedInputState | null> => {
    const response = await call<InputStateResponse>(`${API_ROOT}/apps/${appId}/inputs`, 'GET');
    if (!response.item) return null;
    let values: Record<string, number> = {};
    try {
      const parsed = JSON.parse(response.item.values || '{}') as Record<string, unknown>;
      values = Object.fromEntries(
        Object.entries(parsed).filter(([, value]) => typeof value === 'number' && Number.isFinite(value)),
      ) as Record<string, number>;
    } catch {
      values = {};
    }
    return { id: response.item.id, values, method: response.item.method || null };
  },
  save: async (appId: number, values: Record<string, number>, method: string): Promise<number> => {
    const response = await call<{ id: number }>(`${API_ROOT}/apps/${appId}/inputs`, 'PUT', { values, method });
    return response.id;
  },
};

/** Move apps created as a guest in this browser into the signed-in account. */
export async function claimGuestApps(): Promise<number> {
  if (!accountKey) return 0;
  const response = await call<{ claimed: number }>(`${API_ROOT}/claim`, 'POST');
  return response.claimed ?? 0;
}

/** Copy a public app into the current workspace (plaza "remix"). */
export function remixApp(source: AppRecord) {
  return call<AppRecord>(`${API_ROOT}/apps/${source.id}/remix`, 'POST');
}

/** Download the spec as a JSON file the runtime can render again. */
export function exportSpec(spec: AppSpec, name: string) {
  const blob = new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name || 'atoms-app'}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export interface GenerateOptions {
  prompt: string;
  plan?: SpecPlan | null;
  baseSpec?: AppSpec | null;
  instruction?: string;
}

export async function generatePlan(prompt: string): Promise<SpecPlan> {
  return call<SpecPlan>('/api/v1/atoms/plan', 'POST', { prompt }, 600_000);
}

export async function generateSpec({ prompt, plan, baseSpec, instruction }: GenerateOptions): Promise<AppSpec> {
  return call<AppSpec>(
    '/api/v1/atoms/spec',
    'POST',
    {
      prompt,
      plan: plan ?? null,
      base_spec: baseSpec ?? null,
      instruction: instruction ?? null,
    },
    600_000,
  );
}

export function errorMessage(error: unknown): string {
  const candidate = error as {
    data?: { detail?: string };
    response?: { data?: { detail?: string } };
    message?: string;
  };
  return (
    candidate?.data?.detail ||
    candidate?.response?.data?.detail ||
    candidate?.message ||
    '请求失败，请重试'
  );
}
