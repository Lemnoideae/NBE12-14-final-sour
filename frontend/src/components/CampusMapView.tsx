import React from 'react';
import { MapPin } from 'lucide-react';
import { CampusRoadmap } from './CampusRoadmap';

interface CampusMapViewProps {
  currentLevel: number;
  currentScore: number;
  onBackToCampus: () => void;
  onOpenKoreaMap?: () => void;
}

export const CampusMapView: React.FC<CampusMapViewProps> = ({
  currentLevel,
  currentScore,
  onBackToCampus,
  onOpenKoreaMap,
}) => {
  return (
    <div className="w-full flex flex-col gap-2 animate-fadeIn select-none">
      {/* Header Banner */}
      <div className="rpg-box p-2.5 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-[#4ade80] border-2 border-[#261608] flex items-center justify-center shadow-[1px_1px_0px_#261608]">
            <MapPin className="w-5 h-5 text-[#261608]" />
          </div>
          <div>
            <h2 className="font-pixel text-xs sm:text-sm font-bold text-[#261608]">
              캠퍼스 성장 로드맵 (10단계)
            </h2>
            <p className="text-[10px] text-[#8b5327] font-mono">
              현재 성장 단계: Lv.{currentLevel} / Lv.10
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 [&>button]:whitespace-nowrap [&>button]:shrink-0 [&>button]:min-h-6">
          {onOpenKoreaMap && (
            <button
              onClick={onOpenKoreaMap}
              className="pixel-plaque plaque-yellow text-[10px] font-pixel font-bold px-1.5 py-1 text-[#261608] cursor-pointer"
            >
              전국 지도
            </button>
          )}
          <button
            onClick={onBackToCampus}
            className="pixel-plaque plaque-parchment text-xs font-pixel font-bold px-2 py-1 text-[#261608] cursor-pointer"
          >
            돌아가기
          </button>
        </div>
      </div>

      <CampusRoadmap currentLevel={currentLevel} currentScore={currentScore} />
    </div>
  );
};

