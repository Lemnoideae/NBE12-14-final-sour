// 결제 API (PaymentController, /api/v1/payments).
// 결제 인증은 사용자가 토스 결제창에서 하고, 결제 승인은 우리 백엔드가 토스에 요청한다. 이 모듈은 우리 백엔드만 부른다.
import type { ApiClient } from './client';

/** PaymentStatus.java */
export type PaymentStatus = 'READY' | 'IN_PROGRESS' | 'DONE' | 'ABORTED' | 'EXPIRED' | 'CANCELED';

/** ChargeAmount.java. 이 금액으로만 주문할 수 있다 (그 밖은 400 PAY_INVALID_AMOUNT). 1원 = 1크레딧 */
export const CHARGE_AMOUNTS = [2500, 5000, 10000] as const;

/** PaymentOrderResponse.java. 결제 인증을 시작할 때 토스 SDK requestPayment에 그대로 넘긴다 */
export interface PaymentOrder {
    orderId: string;
    orderName: string;
    amount: number;
}

/** PaymentConfirmRequest.java. 결제 인증 성공 후 successUrl 쿼리의 세 값 */
export interface PaymentConfirmRequest {
    paymentKey: string;
    orderId: string;
    amount: number;
}

/** 200 PaymentConfirmResponse.java. 결제 승인·충전 완료 (같은 요청을 다시 보내도 같은 응답) */
export interface PaymentConfirmed {
    orderId: string;
    status: 'DONE';
    method: string;
    approvedAt: string;
    chargedCredit: number;
    creditBalance: number;
}

/** 202 PaymentPendingResponse.java. 결제 승인 결과를 몰라 확인 중. getPayment로 결과를 확인한다 */
export interface PaymentPending {
    orderId: string;
    status: 'IN_PROGRESS';
}

export type PaymentConfirmResult = PaymentConfirmed | PaymentPending;

/** PaymentFailRequest.java. orderId는 failUrl 쿼리가 아니라 주문 생성 응답의 값, code·message는 failUrl 쿼리의 값 */
export interface PaymentFailRequest {
    orderId: string;
    code: string;
    message?: string | null;
}

/** PaymentFailResponse.java */
export interface PaymentFailed {
    orderId: string;
    status: 'ABORTED';
}

/** PaymentStatusResponse.java. 결제수단·승인 시각은 DONE·CANCELED, 취소 시각은 CANCELED, 실패 코드·메시지는 ABORTED일 때만 있다 */
export interface PaymentDetail {
    orderId: string;
    orderName: string;
    amount: number;
    status: PaymentStatus;
    method: string | null;
    approvedAt: string | null;
    canceledAt: string | null;
    failCode: string | null;
    failMessage: string | null;
}

/** PaymentHistoryResponse.Item. 결제수단은 DONE·CANCELED일 때만 있다 */
export interface PaymentHistoryItem {
    orderId: string;
    orderName: string;
    amount: number;
    status: PaymentStatus;
    method: string | null;
    createdAt: string;
}

/** PaymentHistoryResponse.java. 서버가 생성 시각 최신순으로 준다 */
export interface PaymentHistoryResponse {
    items: PaymentHistoryItem[];
    page: number;
    size: number;
    totalCount: number;
    hasNext: boolean;
}

/** 충전 주문 생성. 허용 금액(2,500·5,000·10,000)이 아니면 400 PAY_INVALID_AMOUNT */
export function createPaymentOrder(client: ApiClient, amount: number, signal?: AbortSignal): Promise<PaymentOrder> {
    return client.request('/payments', { method: 'POST', body: { amount }, signal });
}

/** 결제 승인. 200이면 DONE, 202면 IN_PROGRESS(확인 중). 성공 페이지 새로고침으로 다시 보내도 충전은 한 번만 된다 */
export function confirmPayment(client: ApiClient, request: PaymentConfirmRequest, signal?: AbortSignal): Promise<PaymentConfirmResult> {
    return client.request('/payments/confirm', { method: 'POST', body: request, signal });
}

/** 결제 인증 실패·취소 기록. 이미 기록된 주문이면 처음 기록을 유지하고 같은 200 */
export function recordPaymentFail(client: ApiClient, request: PaymentFailRequest, signal?: AbortSignal): Promise<PaymentFailed> {
    return client.request('/payments/fail', { method: 'POST', body: request, signal });
}

/** 본인 주문 하나의 현재 상태. 없거나 남의 주문이면 404 PAY_ORDER_NOT_FOUND */
export function getPayment(client: ApiClient, orderId: string, signal?: AbortSignal): Promise<PaymentDetail> {
    return client.get(`/payments/${encodeURIComponent(orderId)}`, { signal });
}

/** 결제 내역. 서버 순서(생성 시각 최신순)를 그대로 쓴다 */
export function getMyPayments(client: ApiClient, page = 0, signal?: AbortSignal): Promise<PaymentHistoryResponse> {
    return client.get('/payments/me', { query: { page, size: 20 }, signal });
}