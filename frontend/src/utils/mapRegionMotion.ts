import { parentMapRegion } from '../data/schoolAdministrativeRegion';
import { regionViewport, type MapRegion } from '../data/schoolMapLayout';

const center = (region: MapRegion, serviceLayout: boolean) => region === '전체' ? { cx: 50, cy: 50 } : regionViewport(region, serviceLayout);

/** Motion of the incoming scene in percent of the viewport. 충청 uses its national-map center, not its own crop. */
export function mapRegionMotion(from: MapRegion, to: MapRegion, serviceLayout = false) {
  if (from === to) return undefined;
  const start = center(from, serviceLayout);
  const end = center(to, serviceLayout);
  const dx = end.cx - start.cx;
  const dy = end.cy - start.cy;
  const distance = Math.hypot(dx, dy) || 1;
  const zoomIn = from === '전체' || (serviceLayout && parentMapRegion(to) === from);
  const zoomOut = to === '전체' || (serviceLayout && parentMapRegion(from) === to);
  const travel = zoomIn || zoomOut ? 8 : 16;
  const scale = zoomIn ? .9 : zoomOut ? 1.12 : 1;
  return { x: dx / distance * travel, y: dy / distance * travel, scale };
}
