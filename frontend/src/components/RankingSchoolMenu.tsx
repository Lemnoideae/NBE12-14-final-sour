import { useCallback, useState, type ReactNode } from 'react';
import type { RankingBoardRow } from '../hooks/useRankingBoard';
import { SchoolActionItems, type SchoolActionNavigation, type SchoolActionTarget } from './SchoolActionMenu';

export type RankingSchool = SchoolActionTarget & { score: number };
export type RankingSchoolNavigation = SchoolActionNavigation;
export type RankingSchoolTriggerHandler = (school: RankingSchool, anchorEl: HTMLElement) => void;

export function RankingSchoolTrigger({ row, open, expanded, controlsId, className, children }: {
  row: RankingBoardRow; open?: RankingSchoolTriggerHandler; expanded?: boolean; controlsId?: string; className: string; children: ReactNode;
}) {
  const { schoolId } = row;
  if (schoolId === undefined || !open) return <span className={className}>{children}</span>;
  return <button type="button" aria-expanded={!!expanded} aria-controls={expanded ? controlsId : undefined} aria-label={`${row.name} 학교 메뉴`}
    className={`${className} min-h-6 rounded-sm cursor-pointer hover:underline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-current`}
    onClick={event => open({ id: schoolId, name: row.name, score: row.score, isMine: row.isMine }, event.currentTarget)}>{children}</button>;
}

export function RankingSchoolAccordionPanel({ id, school, source, onVisitSchool, onGoToLogin, visitBlocked, allianceActionsEnabled, onBusyChange, onClose, returnFocusTo }:
  RankingSchoolNavigation & { id: string; school: RankingSchool; source: 'mock' | 'api'; onBusyChange?: (busy: boolean) => void; onClose: () => void; returnFocusTo?: () => HTMLElement | null }) {
  const [busy, setBusy] = useState(false);
  const handleBusy = useCallback((value: boolean) => { setBusy(value); onBusyChange?.(value); }, [onBusyChange]);
  return <div id={id} role="region" aria-label={`${school.name} 학교 메뉴`} data-school-action-accordion="" className="ranking-accordion-body font-pixel text-[#261608]"
    onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); if (!busy) { onClose(); returnFocusTo?.()?.focus(); } } }}>
    <SchoolActionItems school={school} source={source} variant="accordion" onVisitSchool={onVisitSchool} onGoToLogin={onGoToLogin}
      visitBlocked={visitBlocked} allianceActionsEnabled={allianceActionsEnabled} onBusyChange={handleBusy}
      onAfterVisit={onClose} onAfterLogin={onClose} />
  </div>;
}
