import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { useApiClient } from '../api/ApiProvider';
import { getMyCreditHistory, type CreditHistoryItem } from '../api/credits';
import { errorMessage } from '../api/errors';
import { PhoneShell } from './PhoneShell';

const BUTTON = 'pixel-plaque plaque-wood min-h-11 min-w-11 px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-default';
const dateFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });

/** 내 크레딧 충전·사용 내역 (GET /credits/me/history). 크레딧이 실제로 움직인 기록만 있고, 서버가 생성 시각 최신순으로 준다 */
export function CreditHistoryScreenPhone({ onBack }: { onBack: () => void }) {
  const client = useApiClient();
  const [page, setPage] = useState(0);
  const history = useQuery({
    queryKey: ['credits', 'me', page],
    queryFn: ({ signal }) => getMyCreditHistory(client, page, signal),
  });
  const backLabel = '상점으로';
  return (
    <PhoneShell>
      <header className="bg-[#faecc7] border-b-2 border-[#261608] p-2 flex items-center gap-3 shrink-0 font-pixel text-[#261608]">
        <button type="button" onClick={onBack} className={BUTTON} aria-label={`${backLabel} 돌아가기`}>
          <ChevronLeft className="w-4 h-4 inline" aria-hidden="true" /> {backLabel}
        </button>
        <h1 className="text-sm font-black">크레딧 내역</h1>
      </header>
      <section className="flex-1 min-h-0 overflow-y-auto p-3 font-pixel text-[#261608]">
        {history.isPending && <p className="text-xs">크레딧 내역을 불러오는 중…</p>}
        {history.isError && <p role="alert" className="text-xs text-[#7f1d1d]">크레딧 내역을 불러오지 못했습니다. {errorMessage(history.error)}</p>}
        {history.data && <>
          <p className="text-xs font-bold mb-3">보유 크레딧 {history.data.creditBalance.toLocaleString('ko-KR')}</p>
          {history.data.items.length === 0 ? <p className="text-xs">아직 크레딧 내역이 없습니다.</p>
            : <ol aria-label="크레딧 내역" className="list-decimal pl-5 space-y-3">
              {history.data.items.map((row) => <CreditRow key={row.creditHistoryId} row={row} />)}
            </ol>}
        </>}
        {/* 확인 중(IN_PROGRESS)인 결제는 아직 충전 전이라 이 내역에 없다. 결제 상태는 내 정보의 결제 내역에서 본다 */}
        <p className="text-[11px] text-[#8b5327] mt-3">충전한 크레딧이 안 보이면 내 정보 → 결제 내역에서 결제 상태를 확인하세요.</p>
      </section>
      <nav aria-label="크레딧 내역 페이지" className="shrink-0 p-3 border-t-2 border-[#261608] bg-[#faecc7] flex justify-between gap-3 font-pixel">
        <button type="button" className={BUTTON} onClick={() => setPage(page - 1)} disabled={page === 0 || history.isFetching}>이전 페이지</button>
        <button type="button" className={BUTTON} onClick={() => setPage(page + 1)} disabled={history.isFetching || !history.data?.hasNext}>다음 페이지</button>
      </nav>
    </PhoneShell>
  );
}

function CreditRow({ row }: { row: CreditHistoryItem }) {
  const charge = row.type === 'CHARGE';
  return (
    <li className="rpg-box p-3 bg-[#fdf5df] border-2 border-[#261608] shadow-[2px_2px_0px_#261608] text-[11px] break-words">
      {/* 충전은 결제와, 사용은 크레딧 아이템 구매와 연결된다 */}
      <h2 className="text-xs font-black mb-2">{charge ? '크레딧 충전' : row.item?.name ?? '아이템 정보 없음'}</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1">
        <dt>구분</dt><dd>{charge ? '충전' : '사용'}</dd>
        <dt>변동</dt><dd>{charge ? '+' : '-'}{row.amount.toLocaleString('ko-KR')}</dd>
        <dt>변동 뒤 잔액</dt><dd>{row.balanceAfter.toLocaleString('ko-KR')}</dd>
        <dt>시각</dt><dd><time dateTime={row.createdAt}>{dateFormat.format(new Date(row.createdAt))}</time></dd>
      </dl>
    </li>
  );
}
