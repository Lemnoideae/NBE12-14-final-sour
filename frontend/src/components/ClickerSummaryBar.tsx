import { ChevronUp } from 'lucide-react';
import { ClickerArt } from './CampusItemArt';
import { formatContribution } from '../utils/formatContribution';

interface ClickerSummaryBarProps {
  level: number | null;
  power: number;
  contribution: number;
  canUpgrade: boolean;
  onClick: () => void;
}

export function ClickerSummaryBar({ level, power, contribution, canUpgrade, onClick }: ClickerSummaryBarProps) {
  const balance = contribution.toLocaleString('ko-KR');
  const label = `상세 스탯 열기, ${level === null ? '클리커 확인 중' : `클리커 Lv.${level}`}, 보유 기여도 ${balance}점${canUpgrade ? ', 강화 가능' : ''}`;
  return (
    <button
      type="button"
      aria-label={label}
      data-testid="clicker-summary-bar"
      onClick={(event) => { event.currentTarget.focus({ preventScroll: true }); onClick(); }}
      className="w-full min-h-11 mb-1.5 bg-[#faecc7] hover:bg-[#fff7e6] border-2 border-[#261608] shadow-[2px_2px_0px_#261608] px-2 py-1 flex items-center justify-between gap-1 cursor-pointer transition-all active:translate-y-0.5 select-none shrink-0 text-[#261608] font-pixel text-[10px] font-bold"
    >
      <span className="flex items-center gap-1 min-w-0">
        <ClickerArt level={level ?? 0} size={24} />
        <span className="min-w-0 truncate whitespace-nowrap">{level === null ? '클리커 확인 중' : `Lv.${level} · 클릭당 ${power.toLocaleString('ko-KR')}점`}</span>
        {canUpgrade && <span aria-hidden="true">▲</span>}
      </span>
      <span className="shrink-0 whitespace-nowrap">보유 기여도 {formatContribution(contribution)}점</span>
      <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
    </button>
  );
}
