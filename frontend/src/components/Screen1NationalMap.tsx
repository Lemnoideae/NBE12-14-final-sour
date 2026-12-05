import React from 'react';
import { Hand } from 'lucide-react';
import { soundManager } from '../utils/sound';
import { MapArt } from './MapArt.tsx';
import { WorkspaceMapPins } from './WorkspaceMapPins';
import { MapTopThreeCard, MapTopThreeDots } from './MapTopThree';
import { mapFramePercent } from '../utils/workspaceMapPins';
import { MapLayer, SchoolMarker, SchoolBadge, RankRibbon, type MapSceneProps } from './MapParts.tsx';
import { administrativeRegionOf, countAdministrativeRegions, childMapRegions } from '../data/schoolAdministrativeRegion.ts';
import { countByRegion, getTopSchools, type SchoolView } from '../data/schoolDirectory.ts';
import {
  MAP_CLUSTERS,
  SERVICE_MAP_CLUSTERS,
  SERVICE_BROAD_CLUSTERS,
  NATIONAL_PLACEMENTS,
  SERVICE_NATIONAL_PLACEMENTS,
  REGION_TO_FILTER,
  SLOT_OFFSETS_PX,
  nationalRibbonPoint,
  projectToViewport,
  regionViewport,
  regionMarkerPx,
  type MapRegion,
} from '../data/schoolMapLayout.ts';

interface Screen1NationalMapProps extends MapSceneProps {
  /** Service broad regions show child bubbles; leaf regions show schools. Legacy 충청 has its own scene. */
  region: MapRegion;
  schools: readonly SchoolView[];
  onClusterSelect: (region: MapRegion) => void;
  serviceLayout: boolean;
}

export const Screen1NationalMap: React.FC<Screen1NationalMapProps> = ({
  schools, region, regionSchools, selectedSchoolId, onClusterSelect, onSelectSchool, openMenuSchoolId, menuId, embedded: workspace, serviceLayout,
}) => {
  const isNational = region === '전체';
  const children = serviceLayout ? childMapRegions(region) : [];
  const showClusters = isNational || children.length > 0;
  const serviceRegionHintLines: readonly (readonly [string, string])[] | undefined = serviceLayout && !isNational
    ? (showClusters ? [['지역 탭', '확대'], ['빈 곳 더블탭', '전체 지도']] : [['학교 탭', '메뉴'], ['빈 곳 더블탭', '상위 지도']])
    : undefined;
  const singleHint = showClusters ? '지역을 눌러 대학을 확인하세요' : '학교를 눌러 선택하세요';
  const counts = countByRegion(schools);
  const administrativeCounts = countAdministrativeRegions(schools);
  const clusters = serviceLayout
    ? isNational
      ? SERVICE_BROAD_CLUSTERS.map(cluster => ({ ...cluster, count: schools.filter(school => school.filterRegion === cluster.region).length, target: cluster.region, own: (school: SchoolView) => school.filterRegion === cluster.region }))
      : SERVICE_MAP_CLUSTERS.filter(cluster => children.includes(cluster.region)).map(cluster => ({ ...cluster, count: administrativeCounts.get(cluster.region) ?? 0, target: cluster.region, own: (school: SchoolView) => administrativeRegionOf(school) === cluster.region }))
    : MAP_CLUSTERS.map(cluster => ({ ...cluster, count: counts.get(cluster.region) ?? 0, target: REGION_TO_FILTER[cluster.region], own: (school: SchoolView) => school.region === cluster.region }));
  const mySchool = schools.find((school) => school.isMySchool);
  const viewport = isNational ? undefined : regionViewport(region, serviceLayout);
  const placements = serviceLayout ? SERVICE_NATIONAL_PLACEMENTS : NATIONAL_PLACEMENTS;
  const responsivePins = workspace || (serviceLayout && !isNational);
  // Choose only drawable candidates, in the same rank/tie order as the list. Search never changes highlights.
  const topSchools = isNational ? getTopSchools(schools.filter((school) => school.isTop3 && nationalRibbonPoint(school.id)), 3) : [];
  // Service national map (plan §5-2): the TOP 3 go to a fixed card with medal dots on the map, so no ribbon or pin
  // competes with the region bubbles and the own-school tag.
  const topCard = serviceLayout && isNational;
  const cardSchools = topCard ? getTopSchools(schools.filter((school) => school.isTop3), 3) : [];
  const highlighted = new Set((isNational ? topSchools : regionSchools.filter((school) => school.isTop3 && placements[school.id]).slice(0, 3)).map((school) => school.id));
  const pins = responsivePins && !(!isNational && showClusters) ? (viewport ? regionSchools : topCard ? [] : topSchools).flatMap(school => {
    const ribbonPoint = viewport ? undefined : nationalRibbonPoint(school.id);
    const point = viewport ? regionMarkerPx(school.id, viewport, serviceLayout) : ribbonPoint && mapFramePercent(ribbonPoint);
    return point ? [{ school, point, highlighted: highlighted.has(school.id) }] : [];
  }) : [];

  return (
      <>
        <MapLayer>
        <div
          className={`absolute inset-0 w-full h-full pointer-events-none ${serviceLayout ? '' : 'transition-transform duration-300'}`}
          style={
            viewport
              ? { transform: `scale(${viewport.zoom}) translate(${50 - viewport.cx}%, ${50 - viewport.cy}%)`, transformOrigin: '50% 50%' }
              : undefined
          }
        >
          <MapArt alt={isNational ? '대한민국 16비트 도트 지도 배경' : `${region} 권역 확대 지도`} />
        </div>

        <div className="absolute inset-0 z-20 pointer-events-auto">
          {showClusters &&
            clusters.filter(cluster => !serviceLayout || cluster.count > 0).map((cluster) => {
              const count = cluster.count;
              const hasMySchool = mySchool !== undefined && cluster.own(mySchool);
              const hasMedals = topCard && cardSchools.some(cluster.own);
              return (
                <button
                  type="button"
                  key={cluster.id}
                  aria-label={`${cluster.region} 대학 ${count}개, ${cluster.target} 확대`}
                  data-cluster-region={cluster.region}
                  data-has-top3={hasMedals || undefined}
                  data-no-touch44
                  onClick={() => {
                    soundManager.playTabSound();
                    onClusterSelect(cluster.target);
                  }}
                  className="absolute transform -translate-x-1/2 -translate-y-1/2 cursor-pointer z-30 group hover:scale-105 active:scale-95 transition-transform"
                  style={{ left: `${viewport ? projectToViewport(cluster, viewport).x : cluster.x}%`, top: `${viewport ? projectToViewport(cluster, viewport).y : cluster.y}%` }}
                >
                  {hasMySchool && (
                    <div className="absolute inset-0 -m-1.5 rounded-full border-2 border-[#facc15] animate-ping opacity-85 pointer-events-none" />
                  )}
                  {hasMySchool && mySchool && (
                    // Above the bubble: to the right it ran under the 강원 bubble and hid the rank (M1 browser check, 2026-11-08).
                    <div className="game-map-own-tag absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 bg-[#e11d48] text-white border-2 border-[#261608] px-1.5 py-0.5 shadow-[2px_2px_0px_#261608] whitespace-nowrap flex items-center gap-1 z-40 animate-pulse">
                      <span className="w-2 h-2 shrink-0 bg-[#facc15] border border-[#261608]" />
                      <span className="font-pixel text-[11px] sm:text-xs font-black tracking-tight leading-tight" data-testid="my-school-tag">
                        내 학교 {mySchool.shortName} · {mySchool.rank}위
                      </span>
                    </div>
                  )}
                  <div
                    className={`${cluster.size} rounded-full border-2 border-[#261608] shadow-[2px_2px_0px_#261608] flex items-center justify-center font-pixel font-black ${serviceLayout ? `game-map-cluster-label${isNational ? '' : ' game-map-child-cluster-label'}` : cluster.fontSize} text-center leading-tight transition-all`}
                    style={{ backgroundColor: cluster.bg, color: cluster.textColor }}
                  >
                    {serviceLayout ? <span>{cluster.region}<small>{count}</small></span> : <span className="px-0.5">{cluster.region} {count}</span>}
                  </div>
                </button>
              );
            })}

          {topCard && <MapTopThreeDots schools={cardSchools} />}

          {!workspace && !topCard && topSchools.map((school) => {
              const point = nationalRibbonPoint(school.id);
              if (!point) return null;
              return (
                <button
                  type="button"
                  key={school.id}
                  aria-label={`${school.name} 전국 ${school.rank}위`}
                  data-school-id={school.id}
                  data-top-rank={school.rank}
                  data-no-touch44
                  onClick={() => {
                    soundManager.playTabSound();
                    onSelectSchool(school.id);
                  }}
                  className="absolute transform -translate-x-1/2 -translate-y-1/2 cursor-pointer z-35 group"
                  style={{ left: `${point.x}%`, top: `${point.y}%` }}
                >
                  <RankRibbon school={school} />
                  <SchoolBadge
                    school={school}
                    className="w-7 h-7 border-3 border-[#261608] shadow-[2px_2px_0px_#261608] flex items-center justify-center transition-transform group-hover:scale-105 font-pixel font-black text-white text-xs"
                  />
                  <div className="flex justify-center mt-0.5">
                    <div className="px-1 py-0.2 bg-[#fdf5df] border border-[#261608] text-[8px] font-pixel font-bold text-[#261608] text-center whitespace-nowrap shadow-[1px_1px_0px_#261608]">
                      {school.shortName}
                    </div>
                  </div>
                </button>
              );
            })}

          {!responsivePins && viewport && !showClusters &&
            regionSchools.map((school) => {
              const placement = NATIONAL_PLACEMENTS[school.id];
              if (!placement) return null;
              const p = projectToViewport(placement.point, viewport);
              const offset = SLOT_OFFSETS_PX[placement.slot] ?? SLOT_OFFSETS_PX[0];
              return (
                <SchoolMarker
                  key={school.id}
                  school={school}
                  highlighted={highlighted.has(school.id)}
                  selected={school.id === selectedSchoolId}
                  onSelect={onSelectSchool}
                  style={{
                    left: `${p.x}%`,
                    top: `${p.y}%`,
                    transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                  }}
                />
              );
            })}
        </div>
        </MapLayer>
        {responsivePins && (
          <WorkspaceMapPins key={region} pins={pins} selectedId={selectedSchoolId} onSelect={onSelectSchool}
            openMenuSchoolId={openMenuSchoolId} menuId={menuId} landViewport={serviceLayout ? viewport : undefined} />
        )}
        {!workspace && (
          <div data-map-overlay className={`absolute bottom-2 z-25 pointer-events-none max-w-[calc(100%-16px)] ${
            serviceLayout && isNational ? 'game-map-national-hint right-2' : 'left-1/2 -translate-x-1/2'
          }`}>
            <div className="rpg-box px-2.5 py-1 bg-[#fdf5df]/95 border-2 border-[#261608] shadow-[2px_2px_0px_#261608] flex items-center gap-1.5 animate-pulse">
              <Hand className="w-3 h-3 shrink-0 text-[#b45309]" />
              {serviceRegionHintLines ? (
                <div className="font-pixel text-[10px] font-black leading-snug text-[#261608] flex flex-col">
                  {serviceRegionHintLines.map(([action, outcome]) => (
                    <span key={action} className="whitespace-nowrap">
                      <span className="text-[#9a3412]">{action}</span>: {outcome}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="font-pixel text-[10px] font-black text-[#261608]">{singleHint}</span>
              )}
            </div>
          </div>
        )}
        {topCard && <MapTopThreeCard schools={cardSchools} onSelect={onSelectSchool} openMenuSchoolId={openMenuSchoolId} menuId={menuId} />}
      </>
  );
};
