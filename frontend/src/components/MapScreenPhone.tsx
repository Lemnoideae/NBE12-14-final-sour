import type { SchoolId } from '../data/schoolIds.ts';
import React, { useEffect, useId, useRef, useState } from 'react';
import { Search, ChevronDown } from 'lucide-react';
import { API_MODE } from '../api/mode';
import { Screen1NationalMap } from './Screen1NationalMap';
import { Screen2RegionMap } from './Screen2RegionMap';
import { BottomNavFooter, type NavTab } from './BottomNav';
import { useMapSchools } from '../hooks/useMapSchools.ts';
import { LoadNotice } from './LoadNotice';
import type { MapRegion } from '../data/schoolMapLayout.ts';
import { filterSchools } from '../data/schoolDirectory';
import { administrativeRegionOf, childMapRegions, parentMapRegion } from '../data/schoolAdministrativeRegion';
import { MapFrame, MapSearchHeader, SchoolListSheet, formatWorkspaceSearchStatus } from './MapParts';
import { MapSceneViewport } from './MapSceneViewport';
import { WorkspaceMapActionBar, WorkspaceMapSchoolList } from './WorkspaceMapContents';
import { soundManager } from '../utils/sound';

/**
 * A double click on an empty spot returns to the parent map (the national map in legacy mode). Ignore it this soon after the
 * region changed: double-clicking a bubble zooms in on its first click, and the second would land on the new map.
 */
export const RETURN_TO_NATIONAL_GUARD_MS = 500;

/** What the map shows. Kept outside the map in the app so a visit can return to it (M2 A2). */
export interface MapContext {
  region: MapRegion;
  query: string;
  selectedSchoolId?: SchoolId;
  regionsExpanded: boolean;
  /** One-shot request from another screen (가입 신청 → 학교 이름): select this school and move the map to it. */
  focusSchoolId?: SchoolId;
}

export const INITIAL_MAP_CONTEXT: MapContext = { region: '전체', query: '', regionsExpanded: false };

function getSearchPlaceholder(region: MapRegion) {
  if (region === '전체') return '학교 검색 (예: 서울대, KAIST, 부산대)';
  if (region === '대전') return '대전 대학 검색 (예: KAIST, 충남대)';
  if (region === '충청') return '충청 대학 검색 (예: KAIST, 충남대)';
  return `${region} 대학 검색`;
}

interface MapScreenPhoneProps {
  /** Visits a school; service markers select first, while legacy mock markers visit immediately. */
  onSelectSchool?: (schoolId: SchoolId) => void;
  /** Workspace selections reveal school details; onVisit runs from its explicit button. */
  panel?: { onVisit: (schoolId: SchoolId) => void; visitBlocked?: string };
  onNavigateTab?: (tab: NavTab) => void;
  /** Controlled context. Without it the phone keeps its own state (comparison demos). */
  context?: MapContext;
  onContextChange?: (context: MapContext) => void;
  initialRegion?: MapRegion;
  collapsibleChrome?: boolean;
  visitBlocked?: string;
}

/**
 * Map phone shared by the single map and the comparison demo.
 * Plans: docs/261108-1930-m1_school_map_data_plan.md 4-2, docs/261108-2000-m2_map_visit_return_plan.md 4-1.
 */
export const MapScreenPhone: React.FC<MapScreenPhoneProps> = ({
  onSelectSchool,
  panel,
  onNavigateTab = () => {},
  context,
  onContextChange,
  initialRegion = '전체',
  collapsibleChrome = false,
  visitBlocked,
}) => {
  // Mock rows or the server's ranks on the school directory, by mode (SCRUM-162).
  const map = useMapSchools();
  const schools = map.schools;
  const [localContext, setLocalContext] = useState<MapContext>({ ...INITIAL_MAP_CONTEXT, region: initialRegion });
  const [revealMarker, setRevealMarker] = useState(0);
  const [chromeHidden, setChromeHidden] = useState(false);
  const [listExpanded, setListExpanded] = useState(false);
  const searchId = useId();
  const listId = useId();
  const canCollapse = collapsibleChrome && !panel;
  const showChrome = () => {
    setChromeHidden(false);
    requestAnimationFrame(() => document.getElementById(searchId)?.querySelector<HTMLButtonElement>('.game-map-region-toggle, [aria-label="권역 선택"] button')?.focus());
  };
  const toggleRef = useRef<HTMLButtonElement>(null);
  const listToggleRef = useRef<HTMLButtonElement>(null);
  // Outside the frame, which remounts between scenes on comparisons, so the guard survives that.
  const regionChangedAt = useRef(Number.NEGATIVE_INFINITY);
  const current = context ?? localContext;
  const { region, query, selectedSchoolId, regionsExpanded } = current;
  const serviceLayout = API_MODE === 'api';
  const embedded = Boolean(panel);
  const update = (patch: Partial<MapContext>) => {
    const next = { ...current, ...patch };
    if (context) onContextChange?.(next);
    else setLocalContext(next);
  };

  const select = (schoolId: SchoolId) => {
    update({ selectedSchoolId: schoolId });
    if (!panel && !serviceLayout) onSelectSchool?.(schoolId);
  };
  const selectMarker = (schoolId: SchoolId) => {
    select(schoolId);
    if (panel || serviceLayout) setRevealMarker(value => value + 1);
  };
  const selectRow = (schoolId: SchoolId) => {
    if (!serviceLayout) {
      update({ selectedSchoolId: schoolId === selectedSchoolId ? undefined : schoolId });
      return;
    }
    const school = schools.find(item => item.id === schoolId);
    const nextRegion = school ? administrativeRegionOf(school) : undefined;
    if (nextRegion && nextRegion !== region) regionChangedAt.current = performance.now();
    update({ selectedSchoolId: schoolId, region: nextRegion ?? region, regionsExpanded: false });
    setListExpanded(false);
    listToggleRef.current?.focus();
  };
  const changeRegion = (next: MapRegion, fromPicker = false) => {
    if (next !== region) regionChangedAt.current = performance.now();
    if (serviceLayout) {
      const expanded = fromPicker && childMapRegions(next).length > 0;
      const stillVisible = filterSchools(schools, next, '').some(school => school.id === selectedSchoolId);
      update({ region: next, regionsExpanded: expanded, selectedSchoolId: stillVisible ? selectedSchoolId : undefined });
      if (!expanded) toggleRef.current?.focus();
    } else update({ region: next });
  };
  const returnToParent = () => {
    if (region === '전체' || performance.now() - regionChangedAt.current < RETURN_TO_NATIONAL_GUARD_MS) return;
    changeRegion(serviceLayout ? parentMapRegion(region) : '전체');
  };
  // Service maps select first; explicit visit or double click visits unless blocked.
  const blocked = panel?.visitBlocked ?? visitBlocked;
  const visit = panel?.onVisit ?? onSelectSchool ?? (() => {});
  const visitMarker = panel || serviceLayout ? (schoolId: SchoolId) => {
    if (blocked) return;
    soundManager.playBuySound();
    visit(schoolId);
  } : undefined;
  const changeQuery = (next: string) => { if (serviceLayout) setListExpanded(next.trim().length > 0); update({ query: next }); };
  const selectedSchool = schools.find(school => school.id === selectedSchoolId);
  // Handle a focus request once the schools are loaded, the same way picking the school from the list does:
  // select it and zoom to its region (the service map has no per-marker panning)
  const focusSchoolId = current.focusSchoolId;
  useEffect(() => {
    if (focusSchoolId === undefined || map.status !== 'ready') return;
    const school = schools.find(item => item.id === focusSchoolId);
    const nextRegion = school && serviceLayout ? administrativeRegionOf(school) : undefined;
    if (nextRegion && nextRegion !== region) regionChangedAt.current = performance.now();
    update({ selectedSchoolId: school ? focusSchoolId : selectedSchoolId, region: nextRegion ?? region, regionsExpanded: false, focusSchoolId: undefined });
    // `update` and the rest are read fresh at the time the request is handled
  }, [focusSchoolId, map.status]);

  if (map.status !== 'ready') {
    return (
      <LoadNotice
        status={map.status}
        name="학교 지도"
        failureDetail={map.failureDetail}
        onRetry={map.retry}
        variant={panel ? 'panel' : 'phone'}
        onBack={panel ? undefined : () => onNavigateTab('campus')}
      />
    );
  }

  const regionSchools = filterSchools(schools, region, '');
  const isSearching = query.trim().length > 0;
  const listed = isSearching ? filterSchools(regionSchools, region, query) : regionSchools;
  const excluded = isSearching && schools.some(school => school.id === selectedSchoolId) && !listed.some(school => school.id === selectedSchoolId);
  // Only the service list is alphabetical. The map and TOP 3 retain rank order.
  const listRows = serviceLayout ? [...listed].sort((a, b) => a.name.localeCompare(b.name, 'ko') || a.id - b.id) : listed;
  const selectionNotice = excluded ? '선택 학교가 검색 결과에 없습니다.' : '';
  const sceneProps = { embedded, regionSchools, selectedSchoolId, onSelectSchool: selectMarker, onVisitSchool: visitMarker };
  const search = <MapSearchHeader region={region} query={query} placeholder={getSearchPlaceholder(region)}
    onRegionChange={next => changeRegion(next, true)} onQueryChange={changeQuery}
    regionPicker={serviceLayout ? { toggleRef, expanded: regionsExpanded, onToggle: () => update({ regionsExpanded: !regionsExpanded }) } : undefined}
    searchStatus={formatWorkspaceSearchStatus(embedded && !serviceLayout, query, listed.length)}
    selectionNotice={panel ? selectionNotice : undefined} />;
  const listOpen = listExpanded && !(canCollapse && chromeHidden);
  const serviceList = <div className="game-map-service-list" data-hidden={canCollapse && chromeHidden}>
    <div id={listId} inert={canCollapse && chromeHidden}>
      <button ref={listToggleRef} type="button" className="game-map-list-toggle" aria-expanded={listOpen} aria-controls={`${listId}-rows`}
        onClick={() => { soundManager.playTabSound(); setListExpanded(open => !open); }}>
        {listOpen ? '학교 목록 접기' : '학교 목록 펼치기'} · {listed.length}개교
        {listOpen ? <ChevronDown size={16} /> : <ChevronDown size={16} className="rotate-180" />}
      </button>
    </div>
  </div>;
  const serviceListPage = serviceLayout ? <div id={`${listId}-rows`} className="game-map-list-page" hidden={!listOpen}>
    {listOpen && <WorkspaceMapSchoolList schools={listRows} selectedSchoolId={selectedSchoolId} query={query} onSelect={selectRow}
      onVisit={visit} blocked={blocked} revealMarker={revealMarker} serviceLayout selectionNotice={selectionNotice} />}
  </div> : undefined;
  const list = serviceLayout ? serviceList : panel
    ? <WorkspaceMapSchoolList schools={listed} selectedSchoolId={selectedSchoolId} query={query} onSelect={selectRow}
        onVisit={panel.onVisit} blocked={panel.visitBlocked} revealMarker={revealMarker}
        serviceLayout={serviceLayout} selectionNotice={selectionNotice} />
    : <SchoolListSheet title={`${region} 대학 ${regionSchools.length}개`} schools={listed} query={query}
        selectedSchoolId={selectedSchoolId} onQueryChange={changeQuery} onSelectSchool={selectMarker} onNavigateTab={onNavigateTab}
        serviceLayout={serviceLayout} chromeHidden={canCollapse ? chromeHidden : undefined} contentId={canCollapse ? listId : undefined} />;

  // Keep the old scene-specific shell on comparisons; keep controls mounted in the service.
  const frameKey = serviceLayout ? 'service' : String(region === '충청');
  const footer = serviceLayout ? <>
    <div className="game-map-service-action"><WorkspaceMapActionBar school={selectedSchool}
      regional={region !== '전체'} subregions={childMapRegions(region).length > 0} parentRegion={parentMapRegion(region)} onVisit={visit} blocked={blocked} onClearSelection={selectedSchool ? () => update({ selectedSchoolId: undefined }) : undefined} /></div>
    {!panel && <BottomNavFooter activeTab="map" onChangeTab={onNavigateTab} />}
  </> : panel ? <WorkspaceMapActionBar school={listed.find(school => school.id === selectedSchoolId)}
    regional={region !== '전체'} onVisit={panel.onVisit} blocked={panel.visitBlocked} /> : undefined;
  return <MapFrame key={frameKey} embedded={embedded} search={search} list={list} footer={footer} overlayList={serviceLayout}
    chromeHidden={canCollapse ? chromeHidden : undefined} searchId={canCollapse ? searchId : undefined}>
    <MapSceneViewport region={region} animated={serviceLayout} fit={serviceLayout ? 'service' : panel ? 'panel' : undefined} onEmptyDoubleActivate={returnToParent}
      onEmptyActivate={canCollapse ? () => setChromeHidden(hidden => !hidden) : undefined} delayEmptyActivate={region !== '전체'}
      listPage={serviceListPage} listPageOpen={serviceLayout && listOpen}
      overlay={canCollapse && chromeHidden && <button type="button" className="game-mobile-map-show" aria-expanded="false"
        aria-controls={`${searchId} ${listId}`} onClick={showChrome}><Search size={16} /> 검색·목록 보기 <ChevronDown size={16} /></button>}>
      {!serviceLayout && region === '충청'
        ? <Screen2RegionMap {...sceneProps} />
        : <Screen1NationalMap {...sceneProps} schools={schools} region={region}
            serviceLayout={serviceLayout} onClusterSelect={(next) => { changeRegion(next); toggleRef.current?.focus(); }} />}
    </MapSceneViewport>
  </MapFrame>;
};
