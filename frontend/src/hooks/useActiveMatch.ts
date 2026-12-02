import { useAllianceMatch, useMyAlliance } from '../api/alliances';
import { useActiveAllianceMatches } from '../api/allianceLists';
import { matchScoreView } from '../utils/matchScoreView';

/** Read the current membership, first active match, then its score-bearing detail. */
export function useActiveMatch(userId: number, visible: boolean) {
  const membership = useMyAlliance(userId, { visible });
  const mine = membership.isSuccess ? membership.data : null;
  const allianceId = visible && mine?.status === 'IN_MATCH' ? mine.id : null;
  const list = useActiveAllianceMatches(userId, allianceId, visible);
  const item = list.isSuccess ? list.data.pages[0]?.items[0] : undefined;
  const matchId = item?.id ?? 0;
  const detail = useAllianceMatch(userId, matchId, visible, allianceId !== null && !!item && visible);
  const match = detail.isSuccess ? detail.data : undefined;
  if (!visible || !mine || !item || !match || match.status !== 'IN_PROGRESS' || match.id !== item.id) return null;
  const view = matchScoreView(match, mine.id, Date.now());
  if (!view) return null;
  return { mine: mine.name, opponent: item.opponent.name, myScore: view.myScore, opponentScore: view.opponentScore,
    endedAt: match.endedAt, match, allianceId: mine.id };
}
