/**
 * Stand-in for the Supabase client used by unit tests, so tests never touch the real database.
 * Each test sets the answers it needs (rpc results, auth results, table rows) and checks the calls.
 */
import { vi } from 'vitest';

export type Result = { data?: any; error?: any };

export const db = {
  /** rows returned by supabase.from(table)...  (per table) */
  tables: {} as Record<string, Result>,
  /** results of supabase.rpc(name, args) */
  rpc: {} as Record<string, Result | ((args: any) => Result)>,
  /** every .update/.insert/.upsert payload, per table */
  writes: [] as { table: string; op: string; payload: any; filters: any[] }[],
};

function query(table: string) {
  const state = { op: 'select', payload: undefined as any, filters: [] as any[] };
  const result = () => {
    if (state.op !== 'select') db.writes.push({ table, op: state.op, payload: state.payload, filters: state.filters });
    const r = db.tables[`${table}:${state.op}`] ?? db.tables[table] ?? { data: null, error: null };
    return { data: r.data ?? null, error: r.error ?? null };
  };
  const q: any = {
    select: () => q, order: () => q, range: () => q, limit: () => q, in: () => q, neq: () => q, is: () => q,
    eq: (...a: any[]) => { state.filters.push(['eq', ...a]); return q; },
    update: (p: any) => { state.op = 'update'; state.payload = p; return q; },
    insert: (p: any) => { state.op = 'insert'; state.payload = p; return q; },
    upsert: (p: any) => { state.op = 'upsert'; state.payload = p; return q; },
    delete: () => { state.op = 'delete'; return q; },
    single: () => Promise.resolve(result()),
    maybeSingle: () => Promise.resolve(result()),
    then: (res: any, rej: any) => Promise.resolve(result()).then(res, rej),
  };
  return q;
}

export const supabase: any = {
  from: vi.fn((t: string) => query(t)),
  rpc: vi.fn(async (name: string, args: any) => {
    const r = db.rpc[name];
    const out = typeof r === 'function' ? r(args) : r;
    return { data: out?.data ?? null, error: out?.error ?? null };
  }),
  auth: {
    signInWithPassword: vi.fn(async () => ({ data: {}, error: null })),
    signUp: vi.fn(async () => ({ data: { user: { identities: [{}] }, session: null }, error: null })),
    resetPasswordForEmail: vi.fn(async () => ({ data: {}, error: null })),
    verifyOtp: vi.fn(async () => ({ data: {}, error: null })),
    resend: vi.fn(async () => ({ data: {}, error: null })),
    signOut: vi.fn(async () => ({ error: null })),
  },
  functions: { invoke: vi.fn(async () => ({ data: { ok: true }, error: null })) },
  channel: vi.fn(() => { const c: any = { on: () => c, subscribe: () => c }; return c; }),
};

export function resetDb() {
  db.tables = {};
  db.rpc = {};
  db.writes = [];
  vi.clearAllMocks();
}

export const mockModule = () => ({ supabase, isSupabaseConfigured: true, passwordUpdateError: vi.fn(), verifyPassword: vi.fn() });
