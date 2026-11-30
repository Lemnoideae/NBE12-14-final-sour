import { useId, useState } from 'react';
import { BarChart3, List } from 'lucide-react';
import { CampusRoadmap } from './CampusRoadmap';
import { ActiveItemEffect } from './ActiveItemEffect';
import { ClickerUpgradeAltar } from './ClickerUpgradeAltar';
import { DialogPanel } from './DialogPanel';
import { useMockGame } from '../hooks/useMockGame';
import { useClicker } from '../hooks/useClicker';
import { useItemShop } from '../hooks/useItemShop';

/**
 * Body of the campus stats sheet (T5, docs/261110-1005-mockup_remaining_tasks_plan.md §8): the campus stage with
 * both features, then the contribution and clicker boxes that used to sit under the campus. Shows the shared
 * mock game values as they are; no new calculation.
 */
export function CampusStatsSheet({ onGoToShop, desktop = false }: { onGoToShop: () => void; desktop?: boolean }) {
  const { campus, state } = useMockGame();
  const clicker = useClicker();
  const itemShop = useItemShop();
  const [roadmapExpanded, setRoadmapExpanded] = useState(false);
  const roadmapId = useId();
  return (
    <div className="p-3 flex flex-col gap-2 bg-[#fdf5df] text-[#261608]">
      <h2 className={`font-pixel text-sm font-black${clicker.api ? ' flex items-center gap-1' : ''}`}>{clicker.api && <BarChart3 aria-hidden="true" className="size-4 shrink-0" />}상세 스탯</h2>
      <section aria-label="캠퍼스" className="rpg-box p-2 flex flex-col gap-1 shadow-[2px_2px_0px_#261608]">
        <p className="font-pixel text-xs font-bold">🏛️ 캠퍼스 Lv.{campus.level} · {campus.name}</p>
        <ul className="flex flex-wrap gap-1 font-pixel text-[10px] font-bold">
          {campus.features.map((feature, i) => (
            <li key={feature} className="bg-[#fdf5df] border-2 border-[#261608] px-1.5 py-0.5 flex items-center gap-1">
              <span className={`w-1.5 h-1.5 border border-[#261608] inline-block ${i === 0 ? 'bg-[#4ade80]' : 'bg-[#38bdf8]'}`} aria-hidden="true" />
              {feature}
            </li>
          ))}
        </ul>
        <button type="button" aria-expanded={roadmapExpanded} aria-controls={roadmapId}
          onClick={() => setRoadmapExpanded((value) => !value)}
          className="pixel-plaque plaque-parchment min-h-11 px-2 py-1 inline-flex items-center gap-1.5 font-pixel text-xs font-bold cursor-pointer motion-reduce:transition-none motion-reduce:active:transform-none self-start">
          <List aria-hidden="true" className="size-4 shrink-0" />성장 로드맵 {roadmapExpanded ? '접기' : '보기'}
        </button>
        <div id={roadmapId} hidden={!roadmapExpanded} className="min-w-0">
          {roadmapExpanded && <CampusRoadmap currentLevel={campus.level} currentScore={state.schoolScore} />}
        </div>
      </section>
      {clicker.api ? <>
        <ClickerUpgradeAltar clicker={clicker} contribution={state.contribution} desktop={desktop} />
        {itemShop && <ActiveItemEffect shop={itemShop} />}
      </> : <>
        <DialogPanel myContribution={state.contribution} clickerLevel={clicker.level} />
        <button type="button" onClick={onGoToShop}
          className="pixel-plaque plaque-yellow min-h-11 font-pixel text-xs font-bold cursor-pointer">
          상점에서 강화하기
        </button>
      </>}
    </div>
  );
}
