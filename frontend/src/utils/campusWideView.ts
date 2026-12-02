import { CAMPUS_TALL_ASPECT } from '../data/campusGeometry';

export const CAMPUS_WIDE_VIEW_KEY = 'campus-wide-view';
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;

export function createCampusWideViewStore(storage: () => StorageAccess = () => globalThis.localStorage) {
  return {
    load(): boolean {
      try { return storage().getItem(CAMPUS_WIDE_VIEW_KEY) === 'true'; } catch { return false; }
    },
    save(wide: boolean): boolean {
      try { storage().setItem(CAMPUS_WIDE_VIEW_KEY, String(wide)); return true; } catch { return false; }
    },
  };
}

/** Same border-box rule as CAMPUS_FILL_HEIGHT. */
export function campusFrameMaxHeight(width: number): number {
  return (width - 8) * CAMPUS_TALL_ASPECT + 8;
}

export function hasCampusGrowthRoom(width: number, height: number): boolean {
  return campusFrameMaxHeight(width) - height >= 24;
}
