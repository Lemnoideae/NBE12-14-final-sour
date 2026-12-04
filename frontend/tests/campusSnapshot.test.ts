import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client';
import { getCampusSnapshot } from '../src/api/campus';

test('캠퍼스 통합 조회는 include와 인증을 보내고 기존 응답을 돌려준다', async () => {
  const calls: Array<{ url: string; authorization: string | null }> = [];
  const client = createApiClient({ fetch: (async (input, init) => {
    calls.push({ url: String(input), authorization: new Headers(init?.headers).get('Authorization') });
    return new Response(JSON.stringify({ code: 'SUCCESS', message: '성공', data: { activity: null, detail: null, effect: null, failed: [] } }));
  }) as typeof fetch });
  client.session.signIn('token');
  const result = await getCampusSnapshot(client, ['activity', 'detail', 'effect']);
  assert.deepEqual(result.failed, []);
  assert.deepEqual(calls, [{ url: '/api/v1/campus/me?include=activity%2Cdetail%2Ceffect', authorization: 'Bearer token' }]);
});
