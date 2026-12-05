import { RANK_TREND_TONE, rankTrend } from './RankingParts';

interface ScoreProps {
  score: number;
  visiting?: boolean;
  showProgress?: boolean;
  reserveFormat?: string;
  compact?: boolean;
}

export function CampusScoreBox({ score, visiting = false, showProgress = false, reserveFormat = '', compact = false }: ScoreProps) {
  const formattedScore = score.toLocaleString('ko-KR');
  return <div data-testid={visiting && !compact ? 'visit-score' : undefined} title={showProgress ? `${formattedScore}점` : undefined} className={`game-campus-score game-score-digits font-press-start text-xs sm:text-sm text-[#261608] font-black tracking-tight ${showProgress || compact ? 'whitespace-nowrap shrink-0' : 'truncate'} bg-[#fef08a] border-2 border-[#261608] px-1.5 py-0.5 shadow-[1px_1px_0px_#261608]`}>
    {showProgress ? <>
      <span className="campus-score-value">{formattedScore}<span className="text-[10px] font-maple font-bold ml-1 text-[#8b5327]">점</span></span>
      {Array.from('0123456789', (digit) => <span key={digit} aria-hidden="true" className="campus-score-reserve" data-score-sample={reserveFormat.replace(/\d/g, digit)} />)}
    </> : <>{formattedScore}<span className="text-[10px] font-maple font-bold ml-1 text-[#8b5327]">점</span></>}
  </div>;
}

interface RankProps {
  rank: number | null;
  rankDelta: string | null;
  visiting?: boolean;
  compact?: boolean;
  onOpenRankings?: () => void;
}

export function CampusRankButton({ rank, rankDelta, visiting = false, compact = false, onOpenRankings }: RankProps) {
  return <button type="button" onClick={onOpenRankings} className={`pixel-plaque plaque-yellow px-2 py-1 flex items-center gap-1 text-xs font-pixel font-bold cursor-pointer shrink-0 ${compact ? 'campus-compact-rank' : ''}`} title="전국 대학 순위 보기">
    <span>전국 <span data-testid={visiting && !compact ? 'visit-rank' : undefined}>{rank === null ? '순위 없음' : `${rank}위`}</span></span>
    {rankDelta !== null && <span data-testid="rank-change" data-trend={rankTrend(rankDelta)} className={`${compact ? 'campus-compact-rank-change ' : ''}text-[10px] font-mono border border-[#261608] px-1 py-0.2 font-black shadow-[1px_1px_0px_#261608] ${RANK_TREND_TONE[rankTrend(rankDelta)]}`}>{rankDelta}</span>}
  </button>;
}
