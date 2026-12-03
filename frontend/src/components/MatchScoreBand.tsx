import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAuthSession } from '../api/ApiProvider';
import { useMyInfo } from '../api/users';
import { useActiveMatch } from '../hooks/useActiveMatch';
import { matchScoreView } from '../utils/matchScoreView';
import { MatchScoreLine, matchScoreLabel } from './MatchScoreLine';

type Score = NonNullable<ReturnType<typeof useActiveMatch>>;

export function MatchScoreBand({ score, onOpen, now = Date.now() }: { score: Score; onOpen: () => void; now?: number }) {
  const view = matchScoreView(score.match, score.allianceId, now);
  if (!view) return null;
  return <button type="button" data-testid="match-score-band" onClick={onOpen}
    aria-label={matchScoreLabel(view, score.mine, score.opponent)}
    className="w-full min-w-0 min-h-11 px-2 py-1 bg-[#faecc7] border-2 border-[#76502b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#261608]">
    <MatchScoreLine view={view} mine={score.mine} opponent={score.opponent} />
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
