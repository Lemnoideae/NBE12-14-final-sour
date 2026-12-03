import { useEffect, useId, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ANONYMOUS, loadTossPayments, type TossPaymentsWidgets } from '@tosspayments/tosspayments-sdk';
import { ChevronLeft } from 'lucide-react';
import { useApiClient, useAuthSession } from '../api/ApiProvider';
import { errorMessage } from '../api/errors';
import { CHARGE_AMOUNTS, createPaymentOrder, recordPaymentFail, type PaymentOrder } from '../api/payments';
import { paymentReturnUrls, resolveTossClientKey } from '../api/tossPayments';
import { PhoneShell } from './PhoneShell';

const BUTTON = 'pixel-plaque plaque-wood min-h-11 min-w-11 px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-default';

/** 크레딧 충전. 충전 금액을 고른다 (1원 = 1크레딧, PaymentApiDocs) */
export function CreditChargeScreenPhone({ onBack, onGoToLogin, tossClientKey = resolveTossClientKey() }: {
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
    // 결제창 취소(USER_CANCEL). PC 결제창은 failUrl로 가지 않으므로 여기서 실패를 기록하고 주문을 비운다.
    // 실패로 닫힌 주문은 결제 승인이 409로 막히므로, 금액을 다시 골라 새 주문으로 결제하게 한다
    const [canceled, setCanceled] = useState<string | null>(null);
    // 충전한 크레딧은 환불되지 않는다. 동의해야 금액 버튼(= 주문 생성)을 누를 수 있다
    const [agreed, setAgreed] = useState(false);
    const policyTitleId = useId();
    const policyBodyId = useId();
    const fail = useMutation({ mutationFn: ({ orderId, message }: { orderId: string; message: string }) =>
        recordPaymentFail(client, { orderId, code: 'USER_CANCEL', message }) });
    const cancel = (orderId: string, message: string) => {
        fail.mutate({ orderId, message });
        order.reset();
        setCanceled(message);
    };
    return (
        <PhoneShell>
            <header className="bg-[#faecc7] border-b-2 border-[#261608] p-2 flex items-center gap-3 shrink-0 font-pixel text-[#261608]">
                <button type="button" onClick={onBack} className={BUTTON} aria-label={`${backLabel} 돌아가기`}>
                    <ChevronLeft className="w-4 h-4 inline" aria-hidden="true" /> {backLabel}
                </button>
                <h1 className="text-sm font-black">크레딧 충전</h1>
            </header>
            <section aria-label="충전 금액" className="flex-1 min-h-0 overflow-y-auto p-4 font-pixel text-[#261608]">
                {signedIn ? (
                    <>
                        <p className="text-xs mb-3">충전할 금액을 고르세요. 1원 = 1크레딧</p>
                        <div className="grid grid-cols-3 gap-2">
                            {CHARGE_AMOUNTS.map((amount) => (
                                <button key={amount} type="button" className={BUTTON} disabled={!agreed || order.isPending}
                                    onClick={() => { setCanceled(null); order.mutate(amount); }}>{amount.toLocaleString('ko-KR')}원</button>
                            ))}
                        </div>
                        <section aria-labelledby={policyTitleId} className="mt-4 bg-[#fdf5df] border-2 border-[#261608] p-3">
                            <h2 id={policyTitleId} className="text-xs font-black mb-2">크레딧 환불 정책</h2>
                            <ol id={policyBodyId} className="list-decimal pl-4 space-y-1 text-[11px] leading-relaxed text-[#6e3d16]">
                                <li>크레딧은 결제 승인이 완료되면 바로 계정에 충전되며, 1원당 1크레딧입니다.</li>
                                <li>크레딧은 상점의 크레딧 상품 구매에만 사용할 수 있습니다.</li>
                                <li>충전한 크레딧은 디지털 재화의 특성상 사용 여부와 관계없이 환불·결제 취소가 불가능하며, 현금으로 바꾸거나 다른 계정으로 옮길 수 없습니다.</li>
                                <li>크레딧으로 구매한 상품은 구매를 취소하거나 크레딧으로 돌려받을 수 없습니다.</li>
                                <li>회원 탈퇴 시 남은 크레딧은 사용할 수 없으며 환불되지 않습니다.</li>
                                <li>결제가 취소되거나 실패하면 크레딧이 충전되지 않습니다. 결제했는데 크레딧이 보이지 않으면 내 정보 → 결제 내역에서 결제 상태를 확인해 주세요.</li>
                            </ol>
                        </section>
                        <label className="flex items-start gap-2 text-xs mt-3 cursor-pointer">
                            <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} aria-describedby={policyBodyId}
                                className="mt-0.5 w-4 h-4 shrink-0 accent-[#8b5327] cursor-pointer" />
                            <span><strong>[필수]</strong> 위 크레딧 환불 정책을 확인했으며 이에 동의합니다.</span>
                        </label>
                        {canceled !== null && <p role="alert" className="text-xs mt-3 text-[#7f1d1d]">결제가 완료되지 않아 크레딧이 충전되지 않았습니다. {canceled}</p>}
                        {order.isError && <p role="alert" className="text-xs mt-3 text-[#7f1d1d]">주문을 만들지 못했습니다. {errorMessage(order.error)}</p>}
                        {order.data && <p role="status" className="text-xs mt-3">{order.data.orderName} · {order.data.amount.toLocaleString('ko-KR')}원</p>}
                        {/* 주문이 바뀌면 key가 바뀌어 위젯 영역을 새로 만들고 새 금액으로 다시 그린다 */}
                        {order.data && tossClientKey && <PaymentWidgets key={order.data.orderId} clientKey={tossClientKey} order={order.data} onCancel={cancel} />}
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

/**
 * 주문 금액으로 토스 결제위젯(주문서형)을 그린다: setAmount → 결제수단 UI → 약관 UI. 다 그리면 결제하기 버튼을 보여 준다.
 * customerKey는 ANONYMOUS다. 회원 구분은 우리 DB(payment.user_id)가 하고, 토스의 회원 기능(저장 카드 등)은 쓰지 않는다
 */
function PaymentWidgets({ clientKey, order, onCancel }: { clientKey: string; order: PaymentOrder; onCancel: (orderId: string, message: string) => void }) {
    const [widgets, setWidgets] = useState<TossPaymentsWidgets | null>(null);
    // 토스가 결제 요청을 막은 이유 (예: 약관 미동의). PC 결제창은 이런 실패를 failUrl이 아니라 requestPayment의 실패로 알린다
    const [payError, setPayError] = useState<string | null>(null);
    useEffect(() => {
        let active = true;
        void (async () => {
            const toss = await loadTossPayments(clientKey);
            const created = toss.widgets({ customerKey: ANONYMOUS });
            await created.setAmount({ currency: 'KRW', value: order.amount });
            await Promise.all([
                created.renderPaymentMethods({ selector: '#payment-method', variantKey: 'DEFAULT' }),
                created.renderAgreement({ selector: '#agreement', variantKey: 'AGREEMENT' }),
            ]);
            if (active) setWidgets(created);
        })();
        return () => { active = false; };
    }, [clientKey, order.amount]);
    // 결제 인증 시작. 실패로 돌아왔을 때 쓸 orderId는 failUrl에 담는다
    const pay = () => {
        if (!widgets) return;
        setPayError(null);
        widgets.requestPayment({ orderId: order.orderId, orderName: order.orderName, ...paymentReturnUrls(window.location.origin, order.orderId) })
            .catch((error: unknown) => {
                const message = error instanceof Error ? error.message : String(error);
                if ((error as { code?: unknown }).code === 'USER_CANCEL') onCancel(order.orderId, message);
                else setPayError(message);
            });
    };
    return (
        <>
            <div id="payment-method" className="mt-3" />
            <div id="agreement" />
            {widgets && <button type="button" className={`${BUTTON} w-full mt-2`} onClick={pay}>
                {order.amount.toLocaleString('ko-KR')}원 결제하기
            </button>}
            {payError && <p role="alert" className="text-xs mt-2 text-[#7f1d1d]">{payError}</p>}
        </>
    );
}
