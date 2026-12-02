// 토스 결제위젯 설정. 결제 인증은 사용자가 토스 결제창에서 하고, 결제 승인은 우리 백엔드가 한다 (payments.ts)
import type { PaymentConfirmRequest } from './payments';

/**
 * `VITE_TOSS_CLIENT_KEY` (결제위젯 연동 키 test_gck_ / live_gck_). 백엔드 TOSS_SECRET_KEY(gsk)와 같은 상점의 키여야 한다.
 * 없으면 null. Pass `import.meta.env`; tests pass a plain object.
 */
export function resolveTossClientKey(env: Readonly<Record<string, unknown>> | undefined = import.meta.env): string | null {
  const value = env?.VITE_TOSS_CLIENT_KEY;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/**
 * 결제 인증으로 페이지를 떠나기 전에 저장하는 주문번호 (sessionStorage). 돌아와서 실패 기록(PaymentFailRequest.orderId)에 쓴다.
 * 토스는 일부 에러에서 failUrl에 orderId를 주지 않기 때문이다 (PaymentApiDocs)
 */
export const PENDING_PAYMENT_ORDER_KEY = 'sour.payment.orderId';

/** 저장소가 막혀 있어도(브라우저 설정 등) 결제 인증은 그대로 진행한다 */
export function rememberPendingOrder(orderId: string, storage: () => Storage | undefined = () => globalThis.sessionStorage): void {
  try { storage()?.setItem(PENDING_PAYMENT_ORDER_KEY, orderId); } catch { /* 결제 인증은 계속한다 */ }
}

/** 결제 인증 실패로 돌아왔을 때 실패 기록에 쓸 주문번호. 없거나 저장소가 막혀 있으면 null */
export function readPendingOrder(storage: () => Storage | undefined = () => globalThis.sessionStorage): string | null {
  try { return storage()?.getItem(PENDING_PAYMENT_ORDER_KEY) ?? null; } catch { return null; }
}

/** 결제 인증 후 토스가 돌려보낼 주소. 앱은 index.html 하나라 루트 주소 뒤에 표시를 붙인다. 토스는 이 뒤에 결과 값을 덧붙인다 */
export function paymentReturnUrls(origin: string): { successUrl: string; failUrl: string } {
  return { successUrl: `${origin}/?payment=success`, failUrl: `${origin}/?payment=fail` };
}

/**
 * 결제 인증을 마치고 돌아온 주소(successUrl)의 값. `?payment=success&paymentKey=…&orderId=…&amount=…`면 결제 승인 요청 값이고,
 * 아니거나 값이 빠졌으면 null이다. 토스가 덧붙이는 paymentType은 결제 승인에 쓰지 않는다
 */
export function readPaymentSuccess(search: string): PaymentConfirmRequest | null {
  const params = new URLSearchParams(search);
  if (params.get('payment') !== 'success') return null;
  const paymentKey = params.get('paymentKey');
  const orderId = params.get('orderId');
  const amount = Number(params.get('amount'));
  if (!paymentKey || !orderId || !Number.isSafeInteger(amount) || amount <= 0) return null;
  return { paymentKey, orderId, amount };
}

/** 결제 인증에 실패해 돌아온 주소(failUrl)의 값. `?payment=fail&code=…&message=…`면 토스 에러 코드·메시지이고, 아니거나 code가 없으면 null */
export function readPaymentFail(search: string): { code: string; message: string | null } | null {
  const params = new URLSearchParams(search);
  if (params.get('payment') !== 'fail') return null;
  const code = params.get('code');
  if (!code) return null;
  return { code, message: params.get('message') };
}
