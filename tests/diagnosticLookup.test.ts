import { expect, it } from 'vitest';
import { diagnosticLookupPath } from '@/lib/diagnosticLookup';

it('only constructs a public search with a normalized code and optional generation', () => {
  expect(diagnosticLookupPath(' dtc p-0301 ', 'mk4')).toBe('/search?q=P0301&gen=mk4');
  expect(diagnosticLookupPath('u0123')).toBe('/search?q=U0123');
  expect(diagnosticLookupPath('C1A00')).toBe('/search?q=C1A00');
  expect(diagnosticLookupPath('P0301', 'mk4&note=x')).toBeNull();
  for (const invalid of ['', 'P4000', 'P0301 123', 'p0301?user=id', '17 digit vehicle ID', '12345']) {
    expect(diagnosticLookupPath(invalid)).toBeNull();
  }
});
