import type { ClickCoordinates } from '../api/clicks';

export const LIBRARY_RADIUS_METERS = 100;
export const EARTH_RADIUS_METERS = 6_371_000;
export type LibraryProximity = 'near' | 'far' | 'unknown';
export type LibraryDisplay = { kind: 'confirmed'; multiplier: number } | { kind: 'expected' } | null;

export function selectLibraryDisplay(enabled: boolean, valid: boolean, proximity: LibraryProximity, result: { libraryBonus: boolean; multiplier: number } | null): LibraryDisplay {
  if (!enabled || !valid) return null;
  if (result !== null) return result.libraryBonus ? { kind: 'confirmed', multiplier: result.multiplier } : null;
  return proximity === 'near' ? { kind: 'expected' } : null;
}

/** Matches LibraryBonusChecker's haversine calculation; this estimate is not a server decision. */
export function libraryDistanceMeters(from: ClickCoordinates, to: ClickCoordinates): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(to.latitude - from.latitude);
  const dLng = radians(to.longitude - from.longitude);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(a));
}

export function libraryProximity(location: ClickCoordinates | undefined, library: { latitude: number | null; longitude: number | null } | undefined): LibraryProximity {
  if (!location || !library || library.latitude === null || library.longitude === null) return 'unknown';
  return libraryDistanceMeters(location, { latitude: library.latitude, longitude: library.longitude }) <= LIBRARY_RADIUS_METERS ? 'near' : 'far';
}
