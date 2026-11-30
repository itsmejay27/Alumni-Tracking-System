import React, { useEffect, useRef, useState } from 'react';
import { TURNSTILE_SITE_KEY, captchaEnabled } from '@/lib/captcha';
import { tr, usePrefs } from '@/lib/preferences';

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      remove: (id: string) => void;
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
            setProblem('');
            cb.current(token);
          },
          'expired-callback': () => cb.current(null),
          'error-callback': (code?: string | number) => {
            cb.current(null);
            const c = String(code ?? '');
            setProblem(
              c.startsWith('1102')
                ? tr('The bot check is not set up for this website address (error {code}). Please tell the Alumni Affairs Office.', { code: c })
                : c.startsWith('1101') || c.startsWith('1104')
                  ? tr('The bot check key is not valid (error {code}). Please tell the Alumni Affairs Office.', { code: c })
                  : tr('The bot check could not finish (error {code}). Reload the page, or try another browser or turn off ad blockers.', { code: c || '?' })
            );
            // Returning true tells Cloudflare the error was handled
            return true;
          },
        });
      })
      .catch(() => {
        cb.current(null);
        setProblem(tr('The bot check could not load. Check your internet connection, turn off ad blockers for this site, then reload the page.'));
      });
    return () => {
      cancelled = true;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [resetKey, lang, resolvedTheme, theme]);

  if (!captchaEnabled) return null;
  return (
    <div>
      <div ref={box} className="min-h-[65px] flex justify-center" />
      {problem && (
        <p role="alert" className="mt-2 text-xs text-red-700 text-center">
          {problem}
        </p>
      )}
    </div>
  );
}
