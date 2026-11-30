import type { SchoolId } from '../data/schoolIds';
import type { SchoolView } from '../data/schoolDirectory';
import { NATIONAL_PLACEMENTS, nationalRibbonPoint } from '../data/schoolMapLayout';
import { soundManager } from '../utils/sound';

/** Gold, silver and bronze by rank number, so tied ranks share a colour. */
const MEDAL_BG: Record<number, string> = { 1: '#facc15', 2: '#cbd5e1', 3: '#f59e0b' };
const medalBg = (rank: number) => MEDAL_BG[rank] ?? MEDAL_BG[3];

/** Dots closer than this (in map percent) are spread sideways so each stays visible. */
const NEAR_PERCENT = 3;
const SPREAD_PX = 14;

/**
 * Service national map (plan §5-2): the TOP 3 schools are small medal dots at their school position, and their names
 * and ranks live in a fixed card instead of ribbons on the map. Dots are decorative and never take a click, so a
 * region bubble under one stays selectable.
 */
export function MapTopThreeDots({ schools }: { schools: readonly SchoolView[] }) {
  const placed: { x: number; y: number }[] = [];
  return <div className="absolute inset-0 z-35 pointer-events-none" aria-hidden="true" data-testid="map-top3-dots">
    {schools.map((school) => {
      const point = NATIONAL_PLACEMENTS[school.id]?.point ?? nationalRibbonPoint(school.id);
      if (!point) return null;
      const near = placed.filter((other) => Math.abs(other.x - point.x) < NEAR_PERCENT && Math.abs(other.y - point.y) < NEAR_PERCENT).length;
      placed.push(point);
      return <span key={school.id} data-top3-dot={school.rank}
        className="absolute w-3.5 h-3.5 rounded-full border-2 border-[#261608] shadow-[1px_1px_0px_#261608] grid place-items-center font-pixel text-[8px] font-black leading-none text-[#261608]"
        style={{ left: `${point.x}%`, top: `${point.y}%`, translate: `calc(-50% + ${near * SPREAD_PX}px) -50%`, backgroundColor: medalBg(school.rank) }}>
        {school.rank}
      </span>;
    })}
  </div>;
}

/** The fixed TOP 3 legend. A row does what the old ribbon or pin did (phone: select and visit, panel: select its row). */
export function MapTopThreeCard({ schools, onSelect }: { schools: readonly SchoolView[]; onSelect: (id: SchoolId) => void }) {
  if (schools.length === 0) return null;
  return <div role="group" aria-label="전국 TOP 3" data-testid="map-top3-card"
    className="absolute top-2 right-2 z-40 rpg-box bg-[#fdf5df]/95 border-2 border-[#261608] shadow-[2px_2px_0px_#261608] px-1.5 py-1 font-pixel text-[#261608]">
    <p aria-hidden="true" className="text-[10px] font-black leading-tight text-[#b45309]">TOP 3</p>
    <ol className="flex flex-col">
      {schools.map((school) => (
        <li key={school.id}>
          <button type="button" data-school-id={school.id} data-top-rank={school.rank} data-no-touch44
            aria-label={`${school.name} 전국 ${school.rank}위`}
            onClick={() => { soundManager.playTabSound(); onSelect(school.id); }}
            className="min-h-6 w-full flex items-center gap-1 text-left cursor-pointer whitespace-nowrap hover:underline focus-visible:outline-2 focus-visible:outline-[#facc15]">
            <span aria-hidden="true" className="w-3.5 h-3.5 shrink-0 rounded-full border-2 border-[#261608] grid place-items-center text-[8px] font-black leading-none"
              style={{ backgroundColor: medalBg(school.rank) }}>{school.rank}</span>
            <span className="text-[11px] font-bold">{school.shortName}</span>
          </button>
        </li>
      ))}
    </ol>
  </div>;
}
