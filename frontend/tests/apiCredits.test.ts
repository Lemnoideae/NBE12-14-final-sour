import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client';
import { getMyCreditHistory } from '../src/api/credits';

const ok = (data: unknown) => new Response(JSON.stringify({ code: 'SUCCESS', message: '성공', data }), { status: 200 });

interface Call { path: string; method?: string; auth: string | null }

test('크레딧 내역 API를 로그인 토큰과 함께 페이지·크기를 붙여 부르고 응답 data를 그대로 돌려준다', async () => {
    // given: 5,000 충전 뒤 로고 변경권(3,900)을 산 회원. 최신순이라 사용이 먼저 온다
    const history = { items: [
        { creditHistoryId: 2, type: 'USE', amount: 3900, balanceAfter: 1100, item: { id: 5, name: '학교 로고 변경권' }, orderId: null,
            createdAt: '2026-12-03T10:05:00+09:00' },
        { creditHistoryId: 1, type: 'CHARGE', amount: 5000, balanceAfter: 5000, item: null, orderId: 'b6f1e2d3-8a7c-4b5e-9f0a-1c2d3e4f5a6b',
            createdAt: '2026-12-03T10:00:00+09:00' },
    ], page: 0, size: 20, totalCount: 2, hasNext: false, creditBalance: 1100 };
    const calls: Call[] = [];
    const client = createApiClient({ fetch: (async (input, init) => {
        calls.push({ path: String(input), method: init?.method, auth: new Headers(init?.headers).get('Authorization') });
        return ok(history);
    }) as typeof fetch });
    client.session.signIn('member');

    // when
    const result = await getMyCreditHistory(client, 0);

    // then
    assert.deepEqual(result, history);
    assert.deepEqual(calls, [{ path: '/api/v1/credits/me/history?page=0&size=20', method: 'GET', auth: 'Bearer member' }]);
});
