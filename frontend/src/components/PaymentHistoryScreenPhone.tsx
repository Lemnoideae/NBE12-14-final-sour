import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { useApiClient } from '../api/ApiProvider';
import { errorMessage } from '../api/errors';
import { getMyPayments, type PaymentHistoryItem, type PaymentStatus } from '../api/payments';
import { BottomNavFooter, type NavTab } from './BottomNav';
import { PhoneShell } from './PhoneShell';

const BUTTON = 'pixel-plaque plaque-wood min-h-11 min-w-11 px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-default';
const dateFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });

/** 결제 상태를 사용자 문구로. 결제 인증만 하고 결제 승인 전에 끝난 주문(실패·만료)은 충전되지 않았다 */
const STATUS_LABEL: Record<PaymentStatus, string> = {
  READY: '결제 대기',
  IN_PROGRESS: '확인 중',
  DONE: '충전 완료',
  ABORTED: '결제 실패',
  EXPIRED: '기간 만료',
  CANCELED: '결제 취소',
};

/** 내 크레딧 결제 내역 (GET /payments/me). 서버가 생성 시각 최신순으로 준다 */
export function PaymentHistoryScreenPhone({ onBack, embedded = false, onNavigateTab }: {
  onBack: () => void;
  embedded?: boolean;
  onNavigateTab?: (tab: NavTab) => void;
}) {
  const client = useApiClient();
  const [page, setPage] = useState(0);
  const history = useQuery({
    queryKey: ['payments', 'me', page],
    queryFn: ({ signal }) => getMyPayments(client, page, signal),
  });
  // 결제 내역은 내 정보 화면에서 들어온다
  const backLabel = '내 정보로';
  const content = (
    <>
      <header className={embedded ? 'bg-[#faecc7] border-b-2 border-[#261608] px-4 py-2.5 flex items-center gap-3 shrink-0 font-pixel text-[#261608]' : 'bg-[#faecc7] border-b-2 border-[#261608] p-2 flex items-center gap-3 shrink-0 font-pixel text-[#261608]'}>
        <button type="button" onClick={onBack} className={BUTTON} aria-label={`${backLabel} 돌아가기`}>
          <ChevronLeft className="w-4 h-4 inline" aria-hidden="true" /> {backLabel}
        </button>
        <h1 className="text-sm font-black">크레딧 결제 내역</h1>
      </header>
      <section className={embedded ? 'p-4 font-pixel text-[#261608]' : 'flex-1 min-h-0 overflow-y-auto p-3 font-pixel text-[#261608]'}>
        {history.isPending && <p className="text-xs">결제 내역을 불러오는 중…</p>}
        {history.isError && <p role="alert" className="text-xs text-[#7f1d1d]">결제 내역을 불러오지 못했습니다. {errorMessage(history.error)}</p>}
        {history.data && (history.data.items.length === 0 ? <p className="text-xs">아직 결제한 내역이 없습니다.</p>
          : <ol aria-label="결제 내역" className="list-decimal pl-5 space-y-3">
            {history.data.items.map((row) => <PaymentRow key={row.orderId} row={row} />)}
          </ol>)}
      </section>
      <nav aria-label="결제 내역 페이지" className="shrink-0 p-3 border-t-2 border-[#261608] bg-[#faecc7] flex justify-between gap-3 font-pixel">
        <button type="button" className={BUTTON} onClick={() => setPage(page - 1)} disabled={page === 0 || history.isFetching}>이전 페이지</button>
        <button type="button" className={BUTTON} onClick={() => setPage(page + 1)} disabled={history.isFetching || !history.data?.hasNext}>다음 페이지</button>
      </nav>
    </>
  );
  if (embedded) return <div className="flex flex-col font-pixel text-[#261608]">{content}</div>;
  return (
    <PhoneShell statusBar={false}>
      {content}
      {onNavigateTab && <BottomNavFooter activeTab="none" onChangeTab={onNavigateTab} />}
    </PhoneShell>
  );
}

function PaymentRow({ row }: { row: PaymentHistoryItem }) {
  return (
    <li className="rpg-box p-3 bg-[#fdf5df] border-2 border-[#261608] shadow-[2px_2px_0px_#261608] text-[11px] break-words">
      <h2 className="text-xs font-black mb-2">{row.orderName}</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1">
        <dt>결제 금액</dt><dd>{row.amount.toLocaleString('ko-KR')}원</dd>
        <dt>상태</dt><dd>{STATUS_LABEL[row.status]}</dd>
        {row.method && <><dt>결제수단</dt><dd>{row.method}</dd></>}
        <dt>주문 시각</dt><dd><time dateTime={row.createdAt}>{dateFormat.format(new Date(row.createdAt))}</time></dd>
      </dl>
    </li>
  );
}
