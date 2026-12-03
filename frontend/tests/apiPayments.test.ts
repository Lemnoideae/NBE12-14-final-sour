import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client';
import { confirmPayment, createPaymentOrder, getMyPayments, getPayment, recordPaymentFail } from '../src/api/payments';

const ORDER_ID = 'b6f1e2d3-8a7c-4b5e-9f0a-1c2d3e4f5a6b';
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ code: 'SUCCESS', message: '성공', data }), { status });

interface Call { path: string; method?: string; body?: BodyInit | null; auth: string | null }

test('결제 API 다섯 개를 로그인 토큰과 함께 정해진 경로·메서드·본문으로 부르고 응답 data를 그대로 돌려준다', async () => {
    // given: 5,000원 주문 하나의 흐름. 결제 승인은 결과를 몰라 202(확인 중)로 끝난 경우
    const order = { orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000 };
    const pending = { orderId: ORDER_ID, status: 'IN_PROGRESS' };
    const failed = { orderId: ORDER_ID, status: 'ABORTED' };
    const detail = { orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000, status: 'IN_PROGRESS',
        method: null, approvedAt: null, canceledAt: null, failCode: null, failMessage: null };
    const history = { items: [{ orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000, status: 'IN_PROGRESS',
            method: null, createdAt: '2026-12-02T21:00:00+09:00' }], page: 0, size: 20, totalCount: 1, hasNext: false };
    const calls: Call[] = [];
    const client = createApiClient({ fetch: (async (input, init) => {
            const path = String(input);
            calls.push({ path, method: init?.method, body: init?.body, auth: new Headers(init?.headers).get('Authorization') });
            if (path.endsWith('/payments')) return ok(order, 201);
            if (path.endsWith('/payments/confirm')) return ok(pending, 202);
            if (path.endsWith('/payments/fail')) return ok(failed);
            if (path.includes('/payments/me')) return ok(history);
            return ok(detail);
        }) as typeof fetch });
    client.session.signIn('member');

    // when
    const results = [
        await createPaymentOrder(client, 5000),
        await confirmPayment(client, { paymentKey: 'tgen_20261202210000AbCd1', orderId: ORDER_ID, amount: 5000 }),
        await recordPaymentFail(client, { orderId: ORDER_ID, code: 'PAY_PROCESS_CANCELED', message: '사용자에 의해 결제가 취소되었습니다.' }),
        await getPayment(client, ORDER_ID),
        await getMyPayments(client, 0),
    ];

    // then
    assert.deepEqual(results, [order, pending, failed, detail, history]);
    assert.deepEqual(calls, [
        { path: '/api/v1/payments', method: 'POST', body: JSON.stringify({ amount: 5000 }), auth: 'Bearer member' },
        { path: '/api/v1/payments/confirm', method: 'POST',
            body: JSON.stringify({ paymentKey: 'tgen_20261202210000AbCd1', orderId: ORDER_ID, amount: 5000 }), auth: 'Bearer member' },
        { path: '/api/v1/payments/fail', method: 'POST',
            body: JSON.stringify({ orderId: ORDER_ID, code: 'PAY_PROCESS_CANCELED', message: '사용자에 의해 결제가 취소되었습니다.' }), auth: 'Bearer member' },
        { path: `/api/v1/payments/${ORDER_ID}`, method: 'GET', body: undefined, auth: 'Bearer member' },
        { path: '/api/v1/payments/me?page=0&size=20', method: 'GET', body: undefined, auth: 'Bearer member' },
    ]);
});