import { CheckCircle, Lock, Star } from 'lucide-react';
import { CAMPUS_STAGES } from '../data/gameRules';

export function CampusRoadmap({ currentLevel, currentScore }: { currentLevel: number; currentScore: number }) {
  const milestones = CAMPUS_STAGES;

  const currentMilestone = milestones[currentLevel - 1] || milestones[0];
  const nextMilestone = milestones[currentLevel] || null;
  const nextReq = nextMilestone ? nextMilestone.requiredScore : 20000000;
  const prevReq = currentMilestone.requiredScore;
  const progressPercent = nextMilestone
    ? Math.min(100, Math.max(0, Math.floor(((currentScore - prevReq) / (nextReq - prevReq)) * 100)))
    : 100;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {/* Current Level Status Card */}
      <div className="rpg-box p-2.5 flex flex-col gap-1.5 bg-[#fef9c3]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Star className="w-4 h-4 text-[#facc15] fill-[#facc15]" />
            <span className="font-pixel text-xs font-bold text-[#261608]">
              현재 캠퍼스: Lv.{currentLevel} {currentMilestone.name}
            </span>
          </div>
          <span className="text-[10px] font-mono font-bold text-white bg-[#22c55e] border border-[#261608] px-1 shadow-[1px_1px_0px_#261608]">
            운영 중
          </span>
        </div>

        <p className="text-[10px] text-[#8b5327] font-mono">
          {currentMilestone.description}
        </p>

        {/* Progress to next level */}
        {nextMilestone && (
          <div className="flex flex-col gap-1 mt-0.5">
            <div className="flex items-center justify-between text-[10px] font-mono font-bold text-[#8b5327]">
              <span>다음 Lv.{nextMilestone.level}: {nextMilestone.requiredScore.toLocaleString('ko-KR')}점</span>
              <span>{progressPercent}%</span>
            </div>
            <div role="progressbar" aria-label="다음 캠퍼스 레벨까지 진행률" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent} className="w-full h-2.5 bg-[#faecc7] border-2 border-[#261608] shadow-[1px_1px_0px_#261608] p-0.5">
              <div
                className="h-full bg-[#4ade80] border border-[#261608]"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* 10-Level Timeline List */}
      <div className="rpg-box p-1.5 flex flex-col gap-1.5 max-h-[290px] overflow-y-auto">
        {milestones.map((ms) => {
          const isDone = ms.level < currentLevel;
          const isCurrent = ms.level === currentLevel;

          return (
            <div
              key={ms.level}
              role="group"
              aria-label={`캠퍼스 Lv.${ms.level} · ${isDone ? '달성' : isCurrent ? '현재' : '미해금'}`}
              className={`p-2 border-2 transition-all ${
                isCurrent
                  ? 'bg-[#fef08a] border-[#261608] shadow-[2px_2px_0px_#261608]'
                  : isDone
                  ? 'bg-[#ffffff] border-[#261608]/40'
                  : 'bg-stone-100 border-stone-300 opacity-60'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1.5">
                  {isDone ? (
                    <CheckCircle className="w-3.5 h-3.5 text-[#22c55e] shrink-0" />
                  ) : isCurrent ? (
                    <Star className="w-3.5 h-3.5 text-[#facc15] fill-[#facc15] shrink-0" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  )}
                  <span className="font-pixel text-xs font-bold text-[#261608]">
                    Lv.{ms.level} {ms.name}
                  </span>
                </div>
                <span className="font-mono text-[9px] text-[#8b5327] font-bold">
                  {ms.requiredScore.toLocaleString('ko-KR')}점 · {isDone ? '달성' : isCurrent ? '현재' : '미해금'}
                </span>
              </div>

              <div className="flex items-center gap-1 flex-wrap pl-5">
                {ms.features.map((feat) => (
                  <span
                    key={feat}
                    className="text-[9px] font-pixel text-[#261608] bg-[#faecc7] border border-[#261608]/40 px-1 py-0.2"
                  >
                    {feat}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
