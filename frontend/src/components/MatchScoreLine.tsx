import type { matchScoreView } from '../utils/matchScoreView';

type View = NonNullable<ReturnType<typeof matchScoreView>>;

export function matchScoreLabel(view: View, mine: string, opponent: string) {
  return `우리 ${mine} ${view.myScore.toLocaleString('ko-KR')}점 ${view.myPercent}%, 상대 ${opponent} ${view.opponentScore.toLocaleString('ko-KR')}점 ${view.opponentPercent}%, ${view.status}`;
}

/** Shared, non-interactive score display; the enclosing button owns the accessible name. */
export function MatchScoreLine({ view, mine, opponent }: { view: View; mine: string; opponent: string }) {
  const statusParts = view.status.split(/(\d+)/);
  return <span className="@container block w-full min-w-0 font-pixel text-xs font-normal text-[#261608]">
    <span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1">
      <span className="flex min-w-0 items-center gap-1 text-left">
        <span data-testid="score-name-mine" className="min-w-6 truncate text-[#0369a1]">{mine}</span>
        <span data-testid="score-percent-mine" className="shrink-0">{view.myPercent}%</span>
      </span>
      <span className="flex shrink-0 items-center gap-1 whitespace-nowrap">
        <span data-testid="match-score-mine" className="text-sm font-bold text-[#0369a1]">{view.myScore.toLocaleString('ko-KR')}</span>
        <span data-testid="score-bar" aria-hidden="true" className="block h-2 w-8 @sm:w-24 shrink-0 bg-[#b91c1c]"><span data-testid="match-score-ratio" className="block h-full bg-[#0369a1]" style={{ width: `${view.ratio}%` }} /></span>
        <span data-testid="match-score-opponent" className="text-sm font-bold text-[#b91c1c]">{view.opponentScore.toLocaleString('ko-KR')}</span>
      </span>
      <span className="flex min-w-0 items-center justify-end gap-1 text-right">
        <span data-testid="score-percent-opponent" className="shrink-0">{view.opponentPercent}%</span>
        <span data-testid="score-name-opponent" className="min-w-6 truncate text-[#b91c1c]">{opponent}</span>
      </span>
    </span>
    <span data-testid="score-status" className={`block text-center text-[10px] ${view.urgent ? 'text-[#b91c1c]' : 'text-[#261608]'}`}>
      {statusParts.map((part, index) => /^\d+$/.test(part) ? <strong key={index}>{part}</strong> : part)}
    </span>
  </span>;
}
