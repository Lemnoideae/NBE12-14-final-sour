import React, { useEffect, useRef, useState } from 'react';
import { getCampusProgress } from '../utils/gameModel';

const HOVER_QUERY = '(hover: hover)';
const TOOLTIP_DELAY_MS = 500;

/** Display-only campus stage progress. The server remains the source of the school score. */
export function CampusProgressBar({ score }: { score: number }) {
  const { progress, remainingScore, nextStage } = getCampusProgress(score);
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const percentage = progress * 100;
  const message = remainingScore === null || nextStage === null
    ? '최고 단계 달성'
    : `다음 단계(${nextStage}단계)까지 ${remainingScore.toLocaleString('ko-KR')}점`;

  const cancelTimer = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };

  useEffect(() => () => {
    if (timer.current !== null) clearTimeout(timer.current);
  }, []);

  const showAfterDelay = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || !window.matchMedia?.(HOVER_QUERY).matches) return;
    cancelTimer();
    timer.current = setTimeout(() => {
      timer.current = null;
      setTooltipOpen(true);
    }, TOOLTIP_DELAY_MS);
  };

  const hide = () => {
    cancelTimer();
    setTooltipOpen(false);
  };

  return (
    <div className="campus-progress" onPointerEnter={showAfterDelay} onPointerLeave={hide} onPointerCancel={hide}>
      <div
        role="progressbar"
        aria-label="캠퍼스 단계 진행률"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percentage}
        aria-valuetext={message}
        className="campus-progress-track"
      >
        <div data-testid="campus-progress-fill" className="campus-progress-fill" style={{ width: `${percentage}%` }} />
      </div>
      {tooltipOpen && <div role="tooltip" className="campus-progress-tooltip">{message}</div>}
    </div>
  );
}
