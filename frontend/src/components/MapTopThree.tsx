import type { SchoolId } from '../data/schoolIds';
import type { SchoolView } from '../data/schoolDirectory';
import { SERVICE_BROAD_CLUSTERS } from '../data/schoolMapLayout';
import { soundManager } from '../utils/sound';

/** Gold, silver and bronze by rank number, so tied ranks share a colour. */
const MEDAL_BG: Record<number, string> = { 1: '#facc15', 2: '#cbd5e1', 3: '#f59e0b' };
const medalBg = (rank: number) => MEDAL_BG[rank] ?? MEDAL_BG[3];

/** Decorative medals are anchored to the owning broad-region bubble, not individual campus coordinates. */
export function MapTopThreeDots({ schools }: { schools: readonly SchoolView[] }) {
  return <div className="absolute inset-0 z-35 pointer-events-none" aria-hidden="true" data-testid="map-top3-dots">
    {schools.map((school) => {
      const cluster = SERVICE_BROAD_CLUSTERS.find(item => item.region === school.filterRegion);
      if (!cluster) return null;
      const group = schools.filter(item => item.filterRegion === cluster.region);
      const offset = (group.findIndex(item => item.id === school.id) - (group.length - 1) / 2) * 18;
      return <div key={school.id} className={`absolute ${cluster.size} -translate-x-1/2 -translate-y-1/2`}
        style={{ left: `${cluster.x}%`, top: `${cluster.y}%` }}>
        <span data-top3-dot={school.rank} data-top3-region={cluster.region}
          className="absolute bottom-full mb-0.5 left-1/2 w-4 h-4 rounded-full border-2 border-[#261608] shadow-[1px_1px_0px_#261608] grid place-items-center font-pixel text-[9px] font-black leading-none text-[#261608]"
          style={{ translate: `calc(-50% + ${offset}px) 0`, backgroundColor: medalBg(school.rank) }}>
          {school.rank}
        </span>
      </div>;
    })}
  </div>;
}

/** The fixed TOP 3 legend. A row does what the old ribbon or pin did (phone: select and visit, panel: select its row). */
export function MapTopThreeCard({ schools, onSelect, openMenuSchoolId, menuId }: {
  schools: readonly SchoolView[]; onSelect: (id: SchoolId, anchorEl?: HTMLElement) => void; openMenuSchoolId?: SchoolId; menuId?: string;
}) {
  if (schools.length === 0) return null;
  return <div role="group" aria-label="전국 TOP 3" data-testid="map-top3-card"
    className="absolute top-2 right-2 z-40 rpg-box bg-[#fdf5df]/95 border-2 border-[#261608] shadow-[2px_2px_0px_#261608] px-1.5 py-1 font-pixel text-[#261608]">
    <p aria-hidden="true" className="text-[10px] font-black leading-tight text-[#b45309]">TOP 3</p>
    <ol className="flex flex-col">
      {schools.map((school) => (
        <li key={school.id}>
          <button type="button" data-school-id={school.id} data-top-rank={school.rank} data-no-touch44
            aria-label={`${school.name} 전국 ${school.rank}위`} aria-expanded={openMenuSchoolId === school.id ? true : undefined}
            aria-controls={openMenuSchoolId === school.id ? menuId : undefined}
            onClick={event => { soundManager.playTabSound(); onSelect(school.id, event.currentTarget); }}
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
