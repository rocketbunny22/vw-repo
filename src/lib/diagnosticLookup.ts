import { generations } from '@/data/generations';

export function diagnosticCode(input: string) {
  if (input.length > 24) return null;
  const match = input.trim().match(/^(?:DTC\s+)?([PBCU])[ -]?([0-3][0-9A-F]{3})$/i);
  return match ? (match[1] + match[2]).toUpperCase() : null;
}

// A user-initiated browser lookup. Only pass the explicitly selected generation.
export function diagnosticLookupPath(input: string, generation?: string) {
  const code = diagnosticCode(input);
  if (!code || (generation && !generations.some(gen => gen.id === generation))) return null;
  const params = new URLSearchParams({ q: code });
  if (generation) params.set('gen', generation);
  return '/search?' + params;
}
