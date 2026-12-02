import { useMutation } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { useApiClient, useAuthSession } from '../api/ApiProvider';
import { errorMessage } from '../api/errors';
import { CHARGE_AMOUNTS, createPaymentOrder } from '../api/payments';
import { PhoneShell } from './PhoneShell';

const BUTTON = 'pixel-plaque plaque-wood min-h-11 min-w-11 px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-default';

/** 크레딧 충전. 충전 금액을 고른다 (1원 = 1크레딧, PaymentApiDocs) */
export function CreditChargeScreenPhone({ onBack, onGoToLogin }: {
    onBack: () => void; onGoToLogin: () => void;
    /** 토스 결제위젯 클라이언트 키. 기본은 .env의 VITE_TOSS_CLIENT_KEY, 테스트는 직접 넘긴다 */
    tossClientKey?: string | null;
}) {
    const backLabel = '상점으로';
    // 주문 생성 API는 로그인이 필요하다. 비회원에게는 금액 대신 로그인 안내를 보여 준다 (구매 내역 화면과 같은 방식)
    const signedIn = useAuthSession().status === 'signed-in';
    const client = useApiClient();
    // 금액 버튼을 누를 때마다 새 주문(READY)을 만든다. 결제 인증을 시작하지 않은 주문은 서버 스케줄러가 만료시킨다
    const order = useMutation({ mutationFn: (amount: number) => createPaymentOrder(client, amount) });
    return (
        <PhoneShell>
            <header className="bg-[#faecc7] border-b-2 border-[#261608] p-2 flex items-center gap-3 shrink-0 font-pixel text-[#261608]">
                <button type="button" onClick={onBack} className={BUTTON} aria-label={`${backLabel} 돌아가기`}>
                    <ChevronLeft className="w-4 h-4 inline" aria-hidden="true" /> {backLabel}
                </button>
                <h1 className="text-sm font-black">크레딧 충전</h1>
            </header>
            <section aria-label="충전 금액" className="flex-1 p-4 font-pixel text-[#261608]">
                {signedIn ? (
                    <>
                        <p className="text-xs mb-3">충전할 금액을 고르세요. 1원 = 1크레딧</p>
                        <div className="grid grid-cols-3 gap-2">
                            {CHARGE_AMOUNTS.map((amount) => (
                                <button key={amount} type="button" className={BUTTON} disabled={order.isPending}
                                    onClick={() => order.mutate(amount)}>{amount.toLocaleString('ko-KR')}원</button>
                            ))}
                        </div>
                        {order.isError && <p role="alert" className="text-xs mt-3 text-[#7f1d1d]">주문을 만들지 못했습니다. {errorMessage(order.error)}</p>}
                        {order.data && <p role="status" className="text-xs mt-3">{order.data.orderName} · {order.data.amount.toLocaleString('ko-KR')}원</p>}
                    </>
                ) : (
                    <>
                        <p role="status" className="text-xs mb-3">크레딧을 충전하려면 로그인해 주세요.</p>
                        <button type="button" className={BUTTON} onClick={onGoToLogin}>로그인</button>
                    </>
                )}
            </section>
        </PhoneShell>
    );
}