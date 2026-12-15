import { describe, expect, it } from 'vitest';
import { contributionContext, contributionIntent, contributionPath } from '@/lib/contributions';

describe('contribution links', () => {
  it('keeps the current generation and system through sign-in and registration', () => {
    const context = { generation: 'mk1', system: 'brakes' };
    const login = contributionPath('pdf', context, 'en', 'login');
    const intent = contributionIntent(new URL(login, 'https://example.org').searchParams, 'en');
    expect(intent?.signup).toBe('/signup?contribute=pdf&generation=mk1&system=brakes');
    expect(intent?.destination).toBe('/upload?generation=mk1&system=brakes');
    expect(intent?.login).toBe(login);
  });

  it('localizes guide contributions and preserves the internal catalog IDs', () => {
    const params = new URLSearchParams('contribute=guide&system=engine&generation=mk4');
    const intent = contributionIntent(params, 'es-MX');
    expect(intent?.destination).toBe('/es-mx/enviar-guia?generation=mk4&system=engine');
    expect(intent?.login).toBe('/es-mx/iniciar-sesion?contribute=guide&generation=mk4&system=engine');
    expect(intent?.signup).toBe('/es-mx/registro?contribute=guide&generation=mk4&system=engine');
  });

  it('leaves regular account flows alone and drops unrelated search terms and invalid filters', () => {
    expect(contributionIntent(new URLSearchParams(), 'en')).toBeNull();
    expect(contributionIntent(new URLSearchParams('contribute=other'), 'en')).toBeNull();
    const params = new URLSearchParams('contribute=pdf&generation=wrong&system=wrong&q=test');
    expect(contributionContext(params)).toEqual({ generation: undefined, system: undefined });
    expect(contributionIntent(params, 'en')?.destination).toBe('/upload');
  });
});
