import React, { useEffect, useRef, useState } from 'react';
import { TURNSTILE_SITE_KEY, captchaEnabled } from '@/lib/captcha';
import { tr, usePrefs } from '@/lib/preferences';

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      remove: (id: string) => void;
      reset: (id: string) => void;
    };
    __turnstileLoading?: Promise<void>;
  }
}

function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!window.__turnstileLoading) {
    window.__turnstileLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Bot check could not load'));
      document.head.appendChild(s);
    });
  }
  return window.__turnstileLoading;
}

/**
 * "I'm not a robot" check. Calls onToken with a one-time token (or null when it expires).
 * A token works once: change `resetKey` after each sign-in attempt to get a new one.
 * Renders nothing when the bot check is not set up.
 */
export function BotCheck({ onToken, resetKey = 0, theme }: { onToken: (token: string | null) => void; resetKey?: number; theme?: 'light' | 'dark' }) {
  const box = useRef<HTMLDivElement>(null);
  const { lang, resolvedTheme } = usePrefs();
  const cb = useRef(onToken);
  cb.current = onToken;
  // Why the check failed, in words a person can act on (Cloudflare error codes)
  const [problem, setProblem] = useState('');
  const widget = useRef<string | null>(null);
  const waitTimer = useRef<number | undefined>(undefined);
  const clearWait = () => window.clearTimeout(waitTimer.current);
  /** Starts the check again without reloading the page. */
  const tryAgain = () => {
    clearWait();
    setProblem('');
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
  };

  useEffect(() => {
    if (!captchaEnabled || !box.current) return;
    let id: string | null = null;
    let cancelled = false;
    cb.current(null);
    setProblem('');
    loadTurnstile()
      .then(() => {
        if (cancelled || !box.current || !window.turnstile) return;
        id = window.turnstile.render(box.current, {
          sitekey: TURNSTILE_SITE_KEY,
          theme: theme || (resolvedTheme === 'dark' ? 'dark' : 'light'),
          language: lang === 'fil' ? 'tl' : 'en',
          callback: (token: string) => {
            clearWait();
            setProblem('');
            cb.current(token);
          },
          'expired-callback': () => cb.current(null),
          'error-callback': (code?: string | number) => {
            cb.current(null);
            const c = String(code ?? '');
            // Set-up problems won't fix themselves: say so at once
            if (c.startsWith('1102')) {
              setProblem(tr('The bot check is not set up for this website address (error {code}). Please tell the Alumni Affairs Office.', { code: c }));
              return;
            }
            if (c.startsWith('1101') || c.startsWith('1104')) {
              setProblem(tr('The bot check key is not valid (error {code}). Please tell the Alumni Affairs Office.', { code: c }));
              return;
            }
            // Other errors: Cloudflare retries by itself and usually passes; speak up only if it still hasn't
            clearWait();
            waitTimer.current = window.setTimeout(
              () => setProblem(tr('The bot check could not finish (error {code}). Press Try again, or try another browser or turn off ad blockers.', { code: c || '?' })),
              12000
            );
          },
        });
        widget.current = id;
      })
      .catch(() => {
        cb.current(null);
        setProblem(tr('The bot check could not load. Check your internet connection, turn off ad blockers for this site, then reload the page.'));
      });
    return () => {
      cancelled = true;
      clearWait();
      widget.current = null;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [resetKey, lang, resolvedTheme, theme]);

  if (!captchaEnabled) return null;
  return (
    <div>
      <div ref={box} className="min-h-[65px] flex justify-center" />
      {problem && (
        <div role="alert" className="mt-2 text-xs text-red-700 text-center space-y-1.5">
          <p>{problem}</p>
          {widget.current && (
            <button type="button" onClick={tryAgain} className="px-3 py-1 rounded-lg border border-red-300 font-semibold hover:bg-red-50">
              {tr('Try again')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
