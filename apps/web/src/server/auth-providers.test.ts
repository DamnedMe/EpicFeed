import { describe, expect, it } from 'vitest';
import { googleEnabledFromSettings, isGoogleLoginEnabled } from './auth-providers';

describe('googleEnabledFromSettings', () => {
  it('è vero solo se Supabase dice che Google è attivo', () => {
    expect(googleEnabledFromSettings({ external: { google: true, email: true } })).toBe(true);
    expect(googleEnabledFromSettings({ external: { google: false } })).toBe(false);
    expect(googleEnabledFromSettings({ external: {} })).toBe(false);
    expect(googleEnabledFromSettings({})).toBe(false);
    expect(googleEnabledFromSettings('google')).toBe(false);
    expect(googleEnabledFromSettings({ external: { google: 'true' } })).toBe(false);
  });
});

describe('isGoogleLoginEnabled', () => {
  const url = 'https://project.supabase.test';

  it('chiede le impostazioni con la chiave pubblicabile', async () => {
    let seen: { url: string; key: string | null } | null = null;
    const fetchFn = ((input: URL, init?: RequestInit) => {
      seen = { url: input.toString(), key: new Headers(init?.headers).get('apikey') };
      return Promise.resolve(Response.json({ external: { google: true } }));
    }) as typeof fetch;
    await expect(isGoogleLoginEnabled(url, 'sb_publishable_x', fetchFn)).resolves.toBe(true);
    expect(seen).toEqual({ url: `${url}/auth/v1/settings`, key: 'sb_publishable_x' });
  });

  it('nasconde il pulsante se Supabase risponde male o non risponde', async () => {
    const failing = (() => Promise.reject(new Error('rete'))) as typeof fetch;
    const notOk = (() => Promise.resolve(new Response('no', { status: 500 }))) as typeof fetch;
    await expect(isGoogleLoginEnabled(url, 'k', failing)).resolves.toBe(false);
    await expect(isGoogleLoginEnabled(url, 'k', notOk)).resolves.toBe(false);
  });
});
