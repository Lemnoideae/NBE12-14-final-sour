import type { AllianceMatch } from '../api/alliances';

type MatchScore = Pick<AllianceMatch, 'allianceAId' | 'allianceBId' | 'aScore' | 'bScore' | 'endedAt'>;

export function matchContributionView(match: AllianceMatch, myAllianceId: number) {
  const mine = (match.contributions ?? []).filter((entry) => entry.allianceId === myAllianceId);
  if (!mine.length) return null;
  const total = mine.reduce((sum, entry) => sum + entry.score, 0);
  let assigned = 0;
  return mine.map((entry, index) => {
    const percent = total === 0 ? null : index === mine.length - 1
      ? 100 - assigned : Math.round(entry.score / total * 100);
    if (percent !== null) assigned += percent;
    return { universityId: entry.universityId, name: entry.universityName ?? `학교 #${entry.universityId}`,
      score: entry.score, percent };
  });
}

/** The persisted score from one participant's side; null when the alliance is not a participant. Independent of time. */
export function matchScores(match: Omit<MatchScore, 'endedAt'>, myAllianceId: number) {
  const isA = match.allianceAId === myAllianceId;
  if (!isA && match.allianceBId !== myAllianceId) return null;
  const myScore = isA ? match.aScore : match.bScore;
  const opponentScore = isA ? match.bScore : match.aScore;
  const total = myScore + opponentScore;
  return { myScore, opponentScore, ratio: total === 0 ? 50 : myScore / total * 100 };
}

/** Present the persisted score from the perspective of one of the two participants. */
export function matchScoreView(match: MatchScore, myAllianceId: number, now: number) {
  const scores = matchScores(match, myAllianceId);
  if (!scores) return null;
  const end = match.endedAt ? Date.parse(match.endedAt) : NaN;
  const minutes = Math.floor((end - now) / 60_000);
  const status = Number.isFinite(end) && end <= now ? '정산 대기 중'
    : Number.isFinite(end) ? `남은 시간 ${Math.floor(minutes / 60)}시간 ${minutes % 60}분` : '종료 시각 확인 중';
  const myPercent = Math.round(scores.ratio);
  return { ...scores, myPercent, opponentPercent: 100 - myPercent, status,
    urgent: Number.isFinite(end) && end > now && end - now < 10 * 60_000 };
}
