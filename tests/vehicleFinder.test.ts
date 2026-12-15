import { describe, it, expect } from 'vitest';
import { parseVehicle, vehicleOptions } from '@/lib/vehicleFinder';

describe('vehicle browsing', () => {
  it('offers overlapping catalog groups and keeps their original model names', () => {
    const matches = vehicleOptions(2003);
    expect(matches).toContainEqual({ name: 'Mk4', model: 'Jetta/Bora', generation: 'mk4' });
    expect(matches.some(({ generation }) => generation === 'type1')).toBe(true);
    expect(matches.some(({ generation }) => generation === 'mk3')).toBe(false);
  });
  it('accepts a current vehicle and ignores malformed or stale selections', () => {
    const car = { year: 2024, model: 'Golf', generation: 'mk8' };
    expect(parseVehicle(JSON.stringify(car))).toEqual(car);
    expect(parseVehicle(JSON.stringify({ ...car, year: 2002 }))).toBeNull();
    expect(parseVehicle('broken')).toBeNull();
  });
});
