import React from 'react';
import { Minimize2 } from 'lucide-react';
import type { SchoolId } from '../data/schoolIds';
import { SharedImage } from './SharedImage';

interface CompactCampusHudProps {
  schoolName: string;
  schoolInitial: string;
  schoolId: SchoolId;
  badgeColor: string;
  score: number;
  rank: number | null;
  mode?: 'mine' | 'visit';
  controls: string;
  buttonRef?: React.Ref<HTMLButtonElement>;
  onRestore: () => void;
}

export function CompactCampusHud({ schoolName, schoolInitial, schoolId, badgeColor, score, rank, mode = 'mine', controls, buttonRef, onRestore }: CompactCampusHudProps) {
  return <div className="campus-compact-hud rpg-box flex items-center gap-1.5 px-2 min-h-11 font-pixel">
    {mode === 'visit' && <span className="shrink-0 font-pixel text-xs font-bold text-[#fef08a] bg-[#0284c7] border border-[#261608] px-1 leading-tight">방문 중</span>}
    <span className="shrink-0 size-7 border-2 border-[#261608] flex items-center justify-center font-bold" style={{ backgroundColor: badgeColor }}><SharedImage target={{ type: 'school', id: schoolId }} name={schoolName} className="size-full" fallback={schoolInitial} /></span>
    <span className="min-w-0 flex-1 truncate font-pixel text-xs font-bold" title={schoolName}>{schoolName}</span>
    <span className="shrink-0 whitespace-nowrap font-pixel text-xs font-bold">{score.toLocaleString('ko-KR')}점</span>
    <span className="campus-compact-rank shrink-0 whitespace-nowrap font-pixel text-xs">{rank === null ? '순위 없음' : `전국 ${rank}위`}</span>
    <button ref={buttonRef} type="button" aria-expanded="false" aria-controls={controls} onClick={onRestore} className="shrink-0 min-w-11 min-h-11 flex items-center justify-center gap-1 text-xs font-bold">
      <Minimize2 size={16} aria-hidden="true" />원래대로
    </button>
  </div>;
}
