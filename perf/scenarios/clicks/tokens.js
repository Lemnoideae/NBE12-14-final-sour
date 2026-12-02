// 클릭 시나리오에 쓸 access 토큰을 미리 발급해 perf/data/tokens.json에 저장한다. 클릭 시나리오보다 먼저 실행한다.
//
// 서버의 로그인 IP 한도(AuthIpRateLimiter, IP당 10분 30회)는 비밀번호 확인이 끝날 때까지 진행 중인 로그인도 실패로 센다.
// 그래서 IP 하나에서 로그인을 한꺼번에 보내면 429가 난다. 여기서는 LOGIN_CONCURRENCY(10)개씩만 동시에 보낸다.
// 토큰 유효 시간은 60분이라, 발급 후 55분 안에 시나리오를 실행해야 한다(lib/sessions.js가 검사).
//
//   k6 run -e BASE_URL=... -e PER_UNIVERSITY=50 perf/scenarios/clicks/tokens.js    (저장소 루트에서 실행)
import http from 'k6/http';
import { BASE_URL, guardProd } from '../../lib/config.js';
import { PER_UNIVERSITY, TOTAL_ACCOUNTS, accountForVu } from '../../lib/accounts.js';

const LOGIN_CONCURRENCY = 10;
const PASSWORD = __ENV.DEV_ACCOUNT_PASSWORD;
/** 토큰을 몇 개 발급할지. 클릭 시나리오의 최대 VU 수 이상이어야 한다. 기본은 계정 전부 */
const COUNT = Number(__ENV.VUS || TOTAL_ACCOUNTS);
const OUT_FILE = __ENV.TOKENS_FILE || 'perf/data/tokens.json';

guardProd('tokens', 0);
if (!PASSWORD) {
  throw new Error('DEV_ACCOUNT_PASSWORD 환경 변수가 필요합니다 (서버와 같은 값).');
}
if (!Number.isInteger(COUNT) || COUNT < 1 || COUNT > TOTAL_ACCOUNTS) {
  throw new Error(`VUS는 1~${TOTAL_ACCOUNTS} 범위의 정수여야 합니다 (지금 ${COUNT}).`);
}

export const options = {
  scenarios: { tokens: { executor: 'shared-iterations', vus: 1, iterations: 1 } },
  setupTimeout: '60m',
  // http.batch는 기본으로 호스트당 6개까지만 동시에 보낸다
  batchPerHost: LOGIN_CONCURRENCY,
};

function loginRequest(email) {
  return {
    method: 'POST',
    url: `${BASE_URL}/api/v1/auth/login`,
    body: JSON.stringify({ email, password: PASSWORD }),
    params: { headers: { 'Content-Type': 'application/json' }, tags: { name: 'login' } },
  };
}

/**
 * VU 1 ~ COUNT의 계정으로 LOGIN_CONCURRENCY개씩 로그인한다. 하나라도 실패하면 바로 멈춘다
 * (실패는 IP 한도에 10분 동안 남으므로 쌓지 않는다). 첫 묶음 전에 1번 계정을 혼자 확인한다.
 */
export function setup() {
  const emails = [];
  for (let vu = 1; vu <= COUNT; vu++) {
    emails.push(accountForVu(vu).email);
  }

  const tokens = [];
  const universityIds = [];
  const startedAt = Date.now();
  for (let i = 0; i < emails.length; i += i === 0 ? 1 : LOGIN_CONCURRENCY) {
    const chunk = emails.slice(i, i === 0 ? 1 : i + LOGIN_CONCURRENCY);
    const responses = http.batch(chunk.map(loginRequest));
    responses.forEach((res, k) => {
      if (res.status === 0) {
        // 연결 오류는 서버에 닿지 않아 한도에 세지 않는다. 한 번만 다시 보낸다
        const req = loginRequest(chunk[k]);
        res = http.post(req.url, req.body, req.params);
      }
      if (res.status !== 200) {
        throw new Error(`로그인 실패 ${chunk[k]}: HTTP ${res.status} ${res.body}`);
      }
      const { accessToken, user } = res.json('data');
      if (typeof accessToken !== 'string' || !accessToken || !Number.isSafeInteger(user?.universityId) || user.universityId < 1) {
        throw new Error(`로그인 응답에 access 토큰 또는 학교 ID가 없습니다 (VU ${i + k + 1}).`);
      }
      tokens.push(accessToken);
      universityIds.push(user.universityId);
    });
    if (tokens.length % 500 < chunk.length) {
      console.log(`[tokens] ${tokens.length}/${COUNT}`);
    }
  }
  console.log(`[tokens] ${tokens.length}개 발급 (${Math.round((Date.now() - startedAt) / 1000)}초)`);

  return {
    baseUrl: BASE_URL,
    perUniversity: PER_UNIVERSITY,
    issuedAt: startedAt,
    tokens,
    universityIds,
  };
}

export default function () {}

export function handleSummary(data) {
  const issued = data.setup_data;
  if (!issued || !issued.tokens) {
    return { stdout: '[tokens] 발급하지 못해 파일을 저장하지 않았습니다.\n' };
  }
  return {
    [OUT_FILE]: JSON.stringify(issued),
    stdout: `[tokens] ${issued.tokens.length}개를 ${OUT_FILE}에 저장했습니다. 55분 안에 부하 시나리오를 실행하세요.\n`,
  };
}
