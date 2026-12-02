import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAuthSession } from '../api/ApiProvider';
import { useMyInfo } from '../api/users';
import { useActiveMatch } from '../hooks/useActiveMatch';
import { matchScoreView } from '../utils/matchScoreView';

type Score = NonNullable<ReturnType<typeof useActiveMatch>>;

export function MatchScoreBand({ score, onOpen, now = Date.now() }: { score: Score; onOpen: () => void; now?: number }) {
  const view = matchScoreView(score.match, score.allianceId, now);
  if (!view) return null;
  const { myScore, opponentScore, ratio, status } = view;
  return <button type="button" data-testid="match-score-band" onClick={onOpen}
    className="w-full min-h-11 flex flex-wrap items-center gap-x-1 px-2 py-1 font-pixel text-xs font-bold text-[#261608] bg-[#faecc7] border-2 border-[#76502b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#261608]"
    title="진행 중 점수는 최대 1분 늦게 반영됩니다">
    <span className="flex min-w-0 flex-1 basis-full sm:basis-auto items-center gap-1">
      <span aria-hidden="true">⚔</span>
      <span className="min-w-0 flex flex-1 items-center gap-1"><span className="shrink-0">우리</span>{' '}<span className="truncate">{score.mine}</span>{' '}<span data-testid="match-score-mine" className="shrink-0">{myScore.toLocaleString('ko-KR')}</span></span>
      <span aria-hidden="true" className="w-10 sm:w-24 h-2 shrink-0 bg-[#b45309] overflow-hidden"><span data-testid="match-score-ratio" className="block h-full bg-[#0369a1]" style={{ width: `${ratio}%` }} /></span>
      <span className="min-w-0 flex flex-1 items-center gap-1"><span className="shrink-0">상대</span>{' '}<span data-testid="match-score-opponent" className="shrink-0">{opponentScore.toLocaleString('ko-KR')}</span>{' '}<span className="truncate">{score.opponent}</span></span>
    </span>
    <span className="shrink-0 ml-auto">{status}</span>
  </button>;
}

const subscribeVisibility = (onChange: () => void) => {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
};
const isVisible = () => document.visibilityState === 'visible';

/** Current time, refreshed every minute while visible and immediately when the screen becomes visible again. */
export function useMinuteClock(visible: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!visible) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [visible]);
  return now;
}

function SignedInScoreBand({ userId, onOpen }: { userId: number; onOpen: () => void }) {
  const visible = useSyncExternalStore(subscribeVisibility, isVisible, () => false);
  const score = useActiveMatch(userId, visible);
  const now = useMinuteClock(visible);
  return score ? <MatchScoreBand score={score} onOpen={onOpen} now={now} /> : null;
}

export function CampusMatchScoreBand({ onOpen }: { onOpen: () => void }) {
  const signedIn = useAuthSession().status === 'signed-in';
  const me = useMyInfo();
  return signedIn && me.data ? <SignedInScoreBand userId={me.data.id} onOpen={onOpen} /> : null;
}
