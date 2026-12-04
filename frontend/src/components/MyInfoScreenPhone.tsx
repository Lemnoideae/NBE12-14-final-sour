import type { MyInfo } from '../api/users';
import { AccountScreenShell, type AccountScreenProps } from './AccountScreenShell';
import { ImageFallback } from './SharedImage';
import { LibraryBonusControl } from './LibraryBonusControl';
import type { LibraryClickControl } from '../hooks/useCampusClicks';

export function MyInfoScreenPhone({ library, onOpenPaymentHistory, ...props }: AccountScreenProps & {
  library?: LibraryClickControl | null;
  /** 크레딧 결제 내역. 결제 상세(실패·만료·확인 중)는 문제가 생겼을 때만 보므로 상점이 아니라 내 정보에서 연다 */
  onOpenPaymentHistory?: () => void;
}) {
  return <AccountScreenShell {...props} title="내 정보" signedOutText="로그인하면 내 정보를 볼 수 있어요">{(info) =>
    <><ProfileCard info={info} />{library && <LibraryBonusControl control={library} />}
      {onOpenPaymentHistory && <button type="button" onClick={onOpenPaymentHistory}
        className="pixel-plaque plaque-parchment min-h-11 px-3 text-xs font-bold cursor-pointer"><span className="inline-block w-5 text-center mr-1" aria-hidden="true">🧾</span>결제 내역</button>}</>}</AccountScreenShell>;
}

function ProfileCard({ info }: { info: MyInfo }) {
  const rows: Array<[string, string, string]> = [
    ['학교 이메일', info.email, 'my-info-email'],
    ['학교', info.university.name, 'my-info-university'],
    ['학과', info.department.name, 'my-info-department'],
    ['클리커', `Lv.${info.clicker.level} · 클릭당 ${info.clicker.clickPower}점`, 'my-info-clicker'],
    ['기여도', `${info.totalContribScore.toLocaleString()}점`, 'my-info-contribution'],
    ['공격 점수', `${info.totalAttackScore.toLocaleString()}점`, 'my-info-attack'],
  ];
  return (
    <section aria-label="내 프로필" className="rpg-box p-3 bg-[#fdf5df] border-2 border-[#261608] shadow-[2px_2px_0px_#261608] flex flex-col gap-2.5">
      <div className="flex items-center gap-3">
        <div className="w-14 h-14 shrink-0 border-2 border-[#261608] bg-[#faecc7] overflow-hidden flex items-center justify-center text-lg font-black">
          <ImageFallback url={info.profileImageUrl ?? undefined} name={info.nickname} fallback={info.nickname.slice(0, 1)} className="w-full h-full" />
        </div>
        <div className="min-w-0">
          <p data-testid="my-info-nickname" className="text-base font-black truncate">{info.nickname}</p>
          {info.role === 'ADMIN' && <p className="text-[10px] font-bold text-[#1d4ed8]">관리자</p>}
        </div>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
        {rows.map(([label, value, testId]) => (
          <div key={label} className="contents">
            <dt className="text-[#8b5327] font-bold">{label}</dt>
            <dd data-testid={testId} className="break-all">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[10px] text-[#8b5327] leading-tight">학과는 바꿀 수 없어요. 프로필 이미지는 상점의 개인 로고 변경권으로 바꿀 수 있어요.</p>
    </section>
  );
}
