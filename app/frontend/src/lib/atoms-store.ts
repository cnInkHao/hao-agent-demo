/**
 * Persistence + generation access for the builder.
 *
 * Application records live in the FuncSea database. The generated entity routes
 * are used directly so the client stays free of dynamic SDK lookups, and every
 * call goes through the web SDK request pipeline.
 */
import { client } from './api';
import type { AppSpec, SpecPlan } from './spec';

const OWNER_STORAGE_KEY = 'atoms-demo-owner-key';
const API_ROOT = '/api/v1/entities';

export interface AppRecord {
  id: number;
  owner_key: string;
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
}

export interface AppVersionRecord {
  id: number;
  app_id: number;
  version: number;
  spec: string;
  instruction: string;
  created_at?: string;
}

interface ListResponse<T> {
  items: T[];
  total: number;
  skip: number;
  limit: number;
}

export function getOwnerKey(): string {
  if (typeof window === 'undefined') return 'server';
  let key = window.localStorage.getItem(OWNER_STORAGE_KEY);
  if (!key) {
    key = `ws_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    window.localStorage.setItem(OWNER_STORAGE_KEY, key);
  }
  return key;
}

function withQuery(path: string, params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === '') return;
    search.set(key, String(value));
  });
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

async function list<T>(resource: string, filter: Record<string, unknown>, sort = '-updated_at', limit = 100) {
  const response = await client.apiCall.invoke({
    url: withQuery(`${API_ROOT}/${resource}`, {
      query: JSON.stringify(filter),
      sort,
      limit,
    }),
    method: 'GET',
  });
  return response.data as ListResponse<T>;
}

async function read<T>(resource: string, id: number | string) {
  const response = await client.apiCall.invoke({ url: `${API_ROOT}/${resource}/${id}`, method: 'GET' });
  return response.data as T;
}

async function insert<T>(resource: string, data: Record<string, unknown>) {
  const response = await client.apiCall.invoke({ url: `${API_ROOT}/${resource}`, method: 'POST', data });
  return response.data as T;
}

async function patch<T>(resource: string, id: number | string, data: Record<string, unknown>) {
  const response = await client.apiCall.invoke({ url: `${API_ROOT}/${resource}/${id}`, method: 'PUT', data });
  return response.data as T;
}

async function remove(resource: string, id: number | string) {
  await client.apiCall.invoke({ url: `${API_ROOT}/${resource}/${id}`, method: 'DELETE' });
}

export function slugify(title: string) {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const prefix = ascii || 'app';
  return `${prefix}-${Math.random().toString(36).slice(2, 7)}`;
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
  listMine: () => list<AppRecord>('apps', { owner_key: getOwnerKey() }),
  get: (id: number) => read<AppRecord>('apps', id),
  bySlug: async (slug: string) => {
    const result = await list<AppRecord>('apps', { slug }, '-updated_at', 1);
    return result.items[0] ?? null;
  },
  create: (data: Partial<AppRecord>) =>
    insert<AppRecord>('apps', { owner_key: getOwnerKey(), ...data }),
  update: (id: number, data: Partial<AppRecord>) => patch<AppRecord>('apps', id, data),
  remove: (id: number) => remove('apps', id),
};

export const versionsApi = {
  listForApp: async (appId: number) => {
    const result = await list<AppVersionRecord>('app_versions', { app_id: appId }, '-version', 50);
    return result.items;
  },
  create: (data: Pick<AppVersionRecord, 'app_id' | 'version' | 'spec' | 'instruction'>) =>
    insert<AppVersionRecord>('app_versions', data),
};

export interface GenerateOptions {
  prompt: string;
  plan?: SpecPlan | null;
  baseSpec?: AppSpec | null;
  instruction?: string;
}

export async function generatePlan(prompt: string): Promise<SpecPlan> {
  const response = await client.apiCall.invoke({
    url: '/api/v1/atoms/plan',
    method: 'POST',
    data: { prompt },
    options: { timeout: 600_000 },
  });
  return response.data as SpecPlan;
}

export async function generateSpec({ prompt, plan, baseSpec, instruction }: GenerateOptions): Promise<AppSpec> {
  const response = await client.apiCall.invoke({
    url: '/api/v1/atoms/spec',
    method: 'POST',
    data: {
      prompt,
      plan: plan ?? null,
      base_spec: baseSpec ?? null,
      instruction: instruction ?? null,
    },
    options: { timeout: 600_000 },
  });
  return response.data as AppSpec;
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
