import { CAMPUS_ACTION_LABEL, type CampusActionKind, type CampusActionResult, type CampusAttacks } from '../hooks/useCampusAttacks';
import { formatScore } from './VisitingParts';

function describe(result: CampusActionResult): string {
  if (result.kind === 'assist') {
    return `연합 지원 · ${result.acceptedClicks}회 · 학교 +${formatScore(result.assistScore)} · 상대 ${formatScore(result.targetUniversity.totalScore)} · 내 기여도 ${formatScore(result.myContribScore)}${result.assistScore === 0 ? ' (소수점 버림으로 오른 점수가 없을 수 있어요)' : ''}`;
  }
  return `${result.isRival ? '라이벌' : '일반'} 공격 ×${result.multiplier.toFixed(1)} · ${result.acceptedClicks}회 · 피해 ${formatScore(result.damage)} · 상대 ${formatScore(result.targetUniversity.totalScore)}점${result.damage === 0 ? ' (소수점 버림·잔여 점수에 따라 피해가 없을 수 있어요)' : ''}`;
}

/**
 * No text on screen: the confirmed result (batched responses, not every tap) is read out to screen readers only.
 * `kind` is this school's mode; the compact bar has nothing visible, the full one keeps 내 학교로.
 */
export function VisitAttackBar({ attacks, schoolId, onBackToMySchool, kind = 'attack', compact = false }: {
  attacks: CampusAttacks; schoolId: number; onBackToMySchool: () => void; kind?: CampusActionKind; compact?: boolean;
}) {
  const result = attacks.result?.targetUniversity.id === schoolId && attacks.result.kind === kind ? attacks.result : null;
  const status = <p role="status" data-testid="attack-result" className="sr-only">{result ? describe(result) : null}</p>;
  if (compact) return <div data-testid="visit-attack-bar" data-mode={kind}>{status}</div>;
  return (
    <div data-testid="visit-attack-bar" data-mode={kind} className="font-pixel flex items-center justify-end gap-2 px-2 py-2 text-[#261608] bg-[#fff7ed] border-y-2 border-[#261608]">
      <button type="button" onClick={onBackToMySchool} className="pixel-plaque plaque-parchment min-h-11 px-2 text-[10px] font-bold cursor-pointer shrink-0">내 학교로</button>
      {status}
    </div>
  );
}

/** App-root recovery stays reachable even after navigating away from the attacked school. */
export function AttackNotice({ attacks }: { attacks: CampusAttacks | null }) {
  if (!attacks?.notice) return null;
  const label = CAMPUS_ACTION_LABEL[attacks.pendingKind ?? 'attack'];
  return (
    <div role="alert" data-testid="attack-notice" className="w-full max-w-3xl border-2 border-[#8b5327] bg-[#fffbeb] p-3 text-sm font-pixel">
      <p>{attacks.notice}</p>
      {attacks.retryLimited && <button type="button" onClick={attacks.retryLimited} className="pixel-plaque plaque-yellow min-h-12 mt-2 px-3 py-2 text-xs font-bold cursor-pointer">거절된 배치를 제외하고 {label} 재개</button>}
      {attacks.botCheck && <button type="button" onClick={attacks.botCheck.onOpen} className="pixel-plaque plaque-yellow min-h-12 mt-2 px-3 py-2 text-xs font-bold cursor-pointer">{label} 자동 입력 방지 확인</button>}
    </div>
  );
}
