import { useId, useLayoutEffect, useRef } from 'react';
import { Menu } from 'lucide-react';
import type { SchoolView } from '../data/schoolDirectory';
import type { SchoolId } from '../data/schoolIds';
import { soundManager } from '../utils/sound';
import { MapSearchStatus, SchoolBadge, formatWorkspaceSearchStatus } from './MapParts';
import { WorkspaceMenuLabel } from './GameWorkspace';

const NATIONAL_INSTRUCTIONS = [['지역', '클릭', '지역 확대'], ['TOP 3', '클릭', '학교 선택']] as const;
const REGION_INSTRUCTIONS = [['학교', '클릭', '학교 선택'], ['선택 학교', '재클릭', '학교 메뉴'], ['빈 곳', '더블 클릭', '전체 지도']] as const;
const REGION_VISIT_HINT = '선택한 학교를 한 번 더 누르면 메뉴가 열립니다';

function MapVisitButton({ school, onVisit, blocked, descriptionId }: {
  school: SchoolView; onVisit: (id: SchoolId) => void; blocked?: string; descriptionId?: string;
}) {
  return <button type="button" className="game-workspace-action game-nav-control game-map-row-visit"
    aria-label={`${school.name} 방문`}
    aria-disabled={!!blocked} aria-describedby={blocked ? descriptionId : undefined}
    onClick={() => { if (!blocked) { soundManager.playBuySound(); onVisit(school.id); } }}>
    <WorkspaceMenuLabel icon="visit">방문</WorkspaceMenuLabel>
  </button>;
}

export function WorkspaceMapActionBar({ school, regional, subregions = false, parentRegion, menuOpen, menuId, onToggleMenu, blocked, onClearSelection }: {
  school?: SchoolView; regional: boolean; subregions?: boolean; parentRegion?: string; menuOpen?: boolean; menuId?: string;
  onToggleMenu: (anchorEl: HTMLElement) => void; blocked?: string; onClearSelection?: () => void;
}) {
  const noticeId = useId();
  const back = parentRegion && parentRegion !== '전체' ? `${parentRegion} 지도` : '전체 지도';
  const instructions = subregions ? [['지역', '클릭', '지역 확대'], ['빈 곳', '더블 클릭', back]] : regional ? REGION_INSTRUCTIONS.map(row => row[0] === '빈 곳' ? [row[0], row[1], back] : row) : NATIONAL_INSTRUCTIONS;
  return <section aria-label="지도 조작 안내" className="game-map-action-bar">
    {school ? <>
      <div className="game-map-action-selection">
        <span aria-hidden="true"><SchoolBadge school={school} className="size-6 border border-current text-white" /></span>
        <div className={`game-map-action-school${blocked ? ' is-blocked' : ''}`}>
          <div className="game-map-action-school-summary"><strong>{school.name}</strong><small>{school.rank}위 · {school.score.toLocaleString('ko-KR')}점</small></div>
          {blocked && <p id={noticeId}>{blocked}</p>}
        </div>
        <button type="button" className="game-workspace-action game-nav-control game-map-menu-trigger"
          aria-label={`선택한 학교 ${school.name} 메뉴`} aria-expanded={menuOpen} aria-controls={menuOpen ? menuId : undefined}
          aria-describedby={blocked ? noticeId : undefined} onClick={event => { soundManager.playTabSound(); onToggleMenu(event.currentTarget); }}>
          <Menu className="size-5" aria-hidden="true" />
        </button>
        {onClearSelection && <button type="button" aria-label="학교 선택 해제" className="game-map-clear-selection" onClick={onClearSelection}>×</button>}
      </div>
      {!blocked && regional && <p>{REGION_VISIT_HINT}</p>}
    </> : <div className="game-map-action-instructions">{instructions.map(([subject, gesture, outcome]) =>
      <span key={subject + gesture}>{subject} <strong>{gesture}</strong> <span aria-hidden="true">→</span> {outcome}</span>)}</div>}
  </section>;
}

export function WorkspaceMapSchoolList({ schools, selectedSchoolId, query, onSelect, onVisit, blocked, revealMarker, serviceLayout, selectionNotice }: {
  schools: readonly SchoolView[]; selectedSchoolId?: SchoolId; query: string;
  onSelect: (id: SchoolId) => void; onVisit: (id: SchoolId) => void; blocked?: string; revealMarker: number; serviceLayout: boolean;
  selectionNotice?: string;
}) {
  const listRef = useRef<HTMLElement>(null);
  const noticeId = useId();
  const isSearching = query.trim().length > 0;
  const heading = isSearching ? `검색 학교 목록 - ${schools.length}개교` : `학교 목록 · ${schools.length}개교`;
  const searchStatus = formatWorkspaceSearchStatus(serviceLayout, query, schools.length);

  // Marker selections may point below the visible rows; never scroll the surrounding page or move focus.
  useLayoutEffect(() => {
    if (!revealMarker || selectedSchoolId === undefined) return;
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>(`[data-map-school-row="${selectedSchoolId}"]`);
    if (!list || !row) return;
    const bounds = list.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  }, [revealMarker, selectedSchoolId]);

  return <section ref={listRef} aria-label="학교 목록" className="game-map-list">
    <h3 className="font-bold">{heading}</h3>
    {searchStatus && <div><MapSearchStatus text={searchStatus} /></div>}
    {serviceLayout && selectionNotice && <p role="status" className="game-map-search-notice">{selectionNotice}</p>}
    {schools.length === 0 && <p role="status">‘{query.trim()}’에 맞는 학교가 없습니다.</p>}
    <ul aria-label="학교 목록" className="flex flex-col gap-1">
      {schools.map((school) => {
        const selected = selectedSchoolId === school.id;
        return <li key={school.id} data-map-school-row={school.id} data-school-id={school.id} className={`game-map-row ${selected ? 'is-selected' : ''}`}>
          <button type="button" className="game-map-row-select" aria-expanded={serviceLayout ? undefined : selected} aria-pressed={serviceLayout ? selected : undefined}
            onClick={() => { soundManager.playTabSound(); onSelect(school.id); }}>
            <span aria-hidden="true" className="shrink-0"><SchoolBadge school={school} className="size-5 border border-current text-white" /></span>
            <span className="wrap-anywhere">{school.name}{school.isMySchool && <small className="block">내 학교</small>}</span>
          </button>
          {selected && !serviceLayout && <>
            <div className="game-map-row-details">
              <small>{`${school.region} · ${school.city}`} · {school.score.toLocaleString('ko-KR')}점</small>
              {blocked && <p id={noticeId} role="status">{blocked}</p>}
            </div>
            <MapVisitButton school={school} onVisit={onVisit} blocked={blocked} descriptionId={noticeId} />
          </>}
        </li>;
      })}
    </ul>
  </section>;
}
