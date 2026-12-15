import { generations } from '@/data/generations';
import type { VehicleProfile } from '@/types';

export function vehicleOptions(year: number) {
  return generations.flatMap(({ years, id, name, models }) => {
    const [first, last] = years.split('-');
    if (year < Number(first) || (last !== 'Present' && year > Number(last))) return [];
    return models.map((model) => ({ generation: id, name, model }));
  }).sort((a, b) => a.model.localeCompare(b.model, 'en'));
}

export function parseVehicle(value: string | null): VehicleProfile | null {
  if (!value) return null;
  try {
    const car = JSON.parse(value);
    if (!Number.isInteger(car?.year)) return null;
    const match = vehicleOptions(car.year).find(({ generation, model }) =>
      generation === car.generation && model === car.model
    );
    return match ? { generation: match.generation, model: match.model, year: car.year } : null;
  } catch {
    return null;
  }
}
