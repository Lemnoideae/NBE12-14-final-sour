import { REAL_UNIVERSITIES } from './universitiesData';

/** Schools outside the bundled directory still have a badge with the first character of their name. */
export function schoolBadge(university: { id: number; name: string }) {
  const known = REAL_UNIVERSITIES.find((school) => school.id === university.id);
  return known
    ? { name: known.name, firstSyllable: known.firstSyllable, badgeColor: known.badgeColor }
    : { name: university.name, firstSyllable: [...university.name][0] ?? '?', badgeColor: '#8b5327' };
}
