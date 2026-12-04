import { useId } from 'react';
import type { LibraryClickControl } from '../hooks/useCampusClicks';
import type { LocationStatus } from '../utils/clickLocation';

const MESSAGES: Record<LocationStatus, string> = {
  idle: '캠퍼스 화면에서 위치를 확인해요',
  locating: '위치를 확인하고 있어요',
  ready: '위치를 확인했어요. 서버가 최종 판정해요',
  denied: '위치 권한이 거부됐어요. 브라우저 설정을 확인해 주세요',
  unavailable: '위치를 가져오지 못했어요',
  timeout: '위치 확인 시간이 초과됐어요',
  inaccurate: '위치 오차가 100m보다 커서 좌표를 보내지 않아요',
  expired: '위치 유효시간이 지났어요',
  unsupported: '이 브라우저는 위치 확인을 지원하지 않아요',
  insecure: '위치 확인에는 HTTPS가 필요해요',
};

export function LibraryBonusControl({ control }: { control: LibraryClickControl }) {
  const id = useId();
  return <section aria-labelledby={id} className="rpg-box p-3 bg-[#fdf5df] border-2 border-[#261608] font-pixel text-[#261608] space-y-2">
    <h2 id={id} className="font-black text-sm"><span className="inline-block w-5 text-center mr-1" aria-hidden="true">📚</span>도서관 보너스</h2>
    <button type="button" role="switch" aria-checked={control.enabled} onClick={() => control.setEnabled(!control.enabled)}
      className="pixel-plaque plaque-parchment min-h-11 px-3 text-xs font-bold cursor-pointer">
      도서관 보너스 사용 <span aria-hidden="true">{control.enabled ? '켜짐' : '꺼짐'}</span>
    </button>
    <p role="status" data-testid="click-location-status" className="text-xs">
      {control.enabled ? MESSAGES[control.location.status] : '꺼짐 · 일반 클릭은 그대로 적립돼요'}
    </p>
    {control.enabled && <p className="text-xs">{control.proximity === 'near' ? '도서관 근처예요' : control.proximity === 'far'
      ? '가까운 도서관을 찾지 못했어요 (서버가 최종 판정)' : '도서관 근접 여부 판정 불가'}</p>}
    <details><summary className="cursor-pointer min-h-11 text-xs font-bold">자세히</summary>
      <p className="text-xs">실제 위경도를 클릭 요청에 보내며 메모리에 최대 30초만 보관하고 브라우저에 저장하지 않아요.
        보너스는 서버가 최종 판정해요. 이미 전송한 요청은 재시도에도 같은 좌표를 사용해요.</p>
      {control.lastResult && <p data-testid="library-bonus-result" className="text-xs">{control.lastResult.libraryBonus
        ? `최근 서버 반영: 보너스 적용 · 최종 배율 ${control.lastResult.multiplier}배` : '최근 서버 반영: 보너스 미적용'}</p>}
    </details>
  </section>;
}
