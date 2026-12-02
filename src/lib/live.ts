import { useEffect, useRef } from 'react';
import { supabase } from './supabase';

/**
 * Live updates. When a row is added, edited or deleted, the database sends a tiny
 * "this table changed" signal (no data in it). Every open page that shows that table then
 * reloads it with its normal query, so each person still only sees what they are allowed to.
 * Coming back to the tab also reloads, in case a signal was missed while away.
 */
type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
let started = false;

function start() {
  if (started) return;
  started = true;
  supabase
    .channel('db-changes')
    .on('broadcast', { event: 'changed' }, ({ payload }) => {
      const table = (payload as { table?: string } | undefined)?.table;
      if (table) listeners.get(table)?.forEach((fn) => fn());
    })
    .subscribe();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') listeners.forEach((set) => set.forEach((fn) => fn()));
  });
}

/** Calls `reload` (at most about once a second) whenever one of `tables` changes anywhere. */
export function useLiveReload(tables: string[], reload: () => unknown) {
  const latest = useRef(reload);
  latest.current = reload;
  const key = tables.join(',');
  useEffect(() => {
    start();
    let timer: number | undefined;
    const fire = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => latest.current(), 700);
    };
    const names = key.split(',');
    for (const t of names) {
      if (!listeners.has(t)) listeners.set(t, new Set());
      listeners.get(t)!.add(fire);
    }
    return () => {
      window.clearTimeout(timer);
      for (const t of names) listeners.get(t)?.delete(fire);
    };
  }, [key]);
}
