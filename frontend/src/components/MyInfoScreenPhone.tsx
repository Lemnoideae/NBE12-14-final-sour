import { AccountScreenShell, type AccountScreenProps } from './AccountScreenShell';
import { StudentProfileCard } from './StudentProfileCard';
import { LibraryBonusControl } from './LibraryBonusControl';
import type { LibraryClickControl } from '../hooks/useCampusClicks';

export function MyInfoScreenPhone({ library, onOpenPaymentHistory, ...props }: AccountScreenProps & {
  library?: LibraryClickControl | null;
  /** 크레딧 결제 내역. 결제 상세(실패·만료·확인 중)는 문제가 생겼을 때만 보므로 상점이 아니라 내 정보에서 연다 */
  onOpenPaymentHistory?: () => void;
}) {
  return <AccountScreenShell {...props} title="내 정보" signedOutText="로그인하면 내 정보를 볼 수 있어요">{(info) =>
    <><StudentProfileCard info={info} label="내 프로필" email={info.email} admin={info.role === 'ADMIN'}
      footer={<p className="text-[10px] text-[#8b5327] leading-tight">학과는 바꿀 수 없어요. 프로필 이미지는 상점의 개인 로고 변경권으로 바꿀 수 있어요.</p>} />{library && <LibraryBonusControl control={library} />}
      {onOpenPaymentHistory && <button type="button" onClick={onOpenPaymentHistory}
        className="pixel-plaque plaque-parchment min-h-11 px-3 text-xs font-bold cursor-pointer"><span className="inline-block w-5 text-center mr-1" aria-hidden="true">🧾</span>결제 내역</button>}</>}</AccountScreenShell>;
}
