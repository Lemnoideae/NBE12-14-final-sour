import { useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { useApiClient } from '../api/ApiProvider';
import { ApiError, errorMessage } from '../api/errors';
import { confirmPayment, getPayment, recordPaymentFail, type PaymentConfirmRequest } from '../api/payments';
import { readPendingOrder } from '../api/tossPayments';
import { userKeys } from '../api/users';
import { PhoneShell } from './PhoneShell';

// 다시 확인한 시각. 화면은 한국 시간으로 보여 준다
const checkedAtFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', timeStyle: 'medium' });
const BUTTON = 'pixel-plaque plaque-wood min-h-11 min-w-11 px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-default';

/** 결제 승인 실패 사유. 토스가 거절했으면(PAY_CONFIRM_FAILED) 서버 공통 문구 대신 data에 담긴 토스 거절 사유를 쓴다 */
function confirmFailReason(error: unknown): string {
  // 409는 실제로는 결제창을 30분 넘게 열어 둬 주문이 만료(EXPIRED)된 경우다. 백엔드는 토스에 승인을 요청하지 않았다
  if (error instanceof ApiError && error.code === 'PAY_ALREADY_PROCESSED') {
    return '주문 유효 시간(30분)이 지났거나 이미 처리된 주문이라 결제를 승인하지 않았습니다. 다시 충전해 주세요.';
  }
  if (error instanceof ApiError && error.code === 'PAY_CONFIRM_FAILED') {
    const tossMessage = (error.data as { tossMessage?: unknown } | null)?.tossMessage;
    if (typeof tossMessage === 'string' && tossMessage.trim()) return tossMessage;
  }
  return errorMessage(error);
}

/** 결제 인증을 마치고 돌아온 뒤의 크레딧 충전 결과. 돌아온 값으로 결제 승인을 한 번 요청한다 */
export function PaymentResultScreenPhone({ request, onBack }: { request: PaymentConfirmRequest; onBack: () => void }) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  // 충전되면 상점 헤더의 보유 크레딧이 쓰는 내 정보(/users/me)를 다시 불러온다. 확인 중(202)은 아직 충전 전이다
  const refreshMyInfo = () => void queryClient.invalidateQueries({ queryKey: userKeys.me, exact: true });
  const { mutate, isPending, data, error } = useMutation({
    mutationFn: () => confirmPayment(client, request),
    onSuccess: (result) => { if (result.status === 'DONE') refreshMyInfo(); },
  });
  // 결제 승인이 확인 중(202)이면 서버 스케줄러가 나중에 확정한다. 사용자가 버튼을 누를 때만 상태를 조회한다
  const recheck = useMutation({
    mutationFn: () => getPayment(client, request.orderId),
    onSuccess: (detail) => { if (detail.status === 'DONE') refreshMyInfo(); },
  });
  // 다시 확인 결과가 아직 IN_PROGRESS면 버튼을 그대로 두고, DONE·ABORTED로 확정되면 결과를 보여 준다
  const checking = data?.status === 'IN_PROGRESS' && recheck.data?.status !== 'DONE' && recheck.data?.status !== 'ABORTED';
  // 결제 승인은 화면이 다시 그려져도 한 번만 보낸다. 서버도 같은 요청에는 충전 없이 저장된 결과로 응답한다
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    mutate();
  }, [mutate]);
  return (
    <PhoneShell>
      <header className="bg-[#faecc7] border-b-2 border-[#261608] p-2 flex items-center gap-3 shrink-0 font-pixel text-[#261608]">
        <button type="button" onClick={onBack} className={BUTTON} aria-label="상점으로 돌아가기">
          <ChevronLeft className="w-4 h-4 inline" aria-hidden="true" /> 상점으로
        </button>
        <h1 className="text-sm font-black">크레딧 충전 결과</h1>
      </header>
      <section className="flex-1 p-4 font-pixel text-[#261608]">
        {isPending && <p role="status" className="text-xs">결제를 확인하는 중…</p>}
        {error && <p role="alert" className="text-xs text-[#7f1d1d]">결제가 완료되지 않아 크레딧이 충전되지 않았습니다. {confirmFailReason(error)}</p>}
        {data?.status === 'DONE' && <>
          <p role="status" className="text-xs mb-2">{data.chargedCredit.toLocaleString('ko-KR')} 크레딧을 충전했습니다.</p>
          <p className="text-xs">보유 크레딧 {data.creditBalance.toLocaleString('ko-KR')}</p>
        </>}
        {checking && <>
          <p role="status" className="text-xs mb-2">결제를 확인하고 있습니다. 잠시 후 다시 확인해 주세요.</p>
          <button type="button" className={BUTTON} disabled={recheck.isPending} onClick={() => recheck.mutate()}>결제 결과 다시 확인</button>
          {/* 서버 스케줄러가 202 뒤 2분이 지나야 1분 간격으로 토스에 조회해 확정하므로, 그 전에는 다시 확인해도 IN_PROGRESS다 */}
          {recheck.data?.status === 'IN_PROGRESS' && <p role="status" className="text-xs mt-2">
            아직 확인 중입니다. 확인까지 몇 분 걸릴 수 있습니다. (마지막 확인 {checkedAtFormat.format(recheck.submittedAt)})
          </p>}
        </>}
        {/* 1원 = 1크레딧이라 주문 금액이 충전한 크레딧이다 */}
        {recheck.data?.status === 'DONE' && <p role="status" className="text-xs">{recheck.data.amount.toLocaleString('ko-KR')} 크레딧을 충전했습니다.</p>}
        {recheck.data?.status === 'ABORTED' && <p role="alert" className="text-xs text-[#7f1d1d]">
          결제가 완료되지 않아 크레딧이 충전되지 않았습니다. {recheck.data.failMessage ?? ''}
        </p>}
      </section>
    </PhoneShell>
  );
}

/** 결제 인증에 실패해 돌아왔을 때의 결과. 결제 승인 전이라 돈은 나가지 않았다. 저장해 둔 주문번호로 실패를 한 번 기록한다 */
export function PaymentFailScreenPhone({ fail, onBack }: { fail: { code: string; message: string | null }; onBack: () => void }) {
  const client = useApiClient();
  const { mutate } = useMutation({
    mutationFn: (orderId: string) => recordPaymentFail(client, { orderId, code: fail.code, message: fail.message }),
  });
  // 실패 기록은 화면이 다시 그려져도 한 번만 보낸다. 주문번호가 없으면(저장소가 막힘) 기록 없이 안내만 한다
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const orderId = readPendingOrder();
    if (orderId) mutate(orderId);
  }, [mutate]);
  return (
    <PhoneShell>
      <header className="bg-[#faecc7] border-b-2 border-[#261608] p-2 flex items-center gap-3 shrink-0 font-pixel text-[#261608]">
        <button type="button" onClick={onBack} className={BUTTON} aria-label="상점으로 돌아가기">
          <ChevronLeft className="w-4 h-4 inline" aria-hidden="true" /> 상점으로
        </button>
        <h1 className="text-sm font-black">크레딧 충전 결과</h1>
      </header>
      <section className="flex-1 p-4 font-pixel text-[#261608]">
        <p role="alert" className="text-xs text-[#7f1d1d]">결제가 완료되지 않아 크레딧이 충전되지 않았습니다. {fail.message ?? ''}</p>
      </section>
    </PhoneShell>
  );
}
