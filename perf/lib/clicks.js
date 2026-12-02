// POST /api/v1/clicks 시나리오들이 함께 쓰는 설정, 로그인, 요청.
//
// 회원당 한도(ActionRateLimiter 10초 12회, ClickCountLimiter 60초 900클릭)를 넘으면 429와 함께
// 24시간 확인 필요 상태가 되므로, VU 1개 = 계정 1개로 고정하고 1초에 한 번 CLICK_COUNT(기본 14)클릭만 보낸다.
// 그래서 초당 요청 수 ≈ VU 수다. 계정은 학교 100곳에 고르게 나눠 배정한다(lib/accounts.js).
//
// 로그인은 여기서 하지 않는다. scenarios/clicks/tokens.js가 미리 발급한 perf/data/tokens.json을 읽는다.
// - 서버의 로그인 IP 한도(IP당 10분 30회)는 진행 중인 로그인도 세므로, IP 하나에서 VU 수천 개가 로그인하면 429가 난다
// - setup()의 반환값은 VU마다 복사되지만, SharedArray는 한 번만 메모리에 올린다
import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';
import { BASE_URL, guardProd } from './config.js';
import { TOTAL_ACCOUNTS } from './accounts.js';
import { PACE_SECONDS, tokenForVu, validateSessions } from './sessions.js';

const CLICK_COUNT = Number(__ENV.CLICK_COUNT || 14);

const rateLimited = new Counter('clicks_rate_limited'); // 429: 회원당 한도 초과
const forbidden = new Counter('clicks_forbidden'); // 403: 확인 필요 상태 등

/** load, spike의 최대 VU 수. 기본은 계정 전부(학교 100곳 × PER_UNIVERSITY) */
export const VUS = Number(__ENV.VUS || TOTAL_ACCOUNTS);

function maxVus(scenario) {
  return scenario.vus ?? Math.max(...scenario.stages.map((stage) => stage.target));
}

/**
 * 운영 보호 장치와 입력 검사를 거친 뒤 k6 options를 만든다. 각 시나리오 파일의 init 단계에서 부른다.
 * 한 계정을 두 VU가 같이 쓰면 회원당 한도를 넘으므로, 최대 VU 수는 계정 수 이하여야 한다.
 */
export function clickOptions(name, scenario) {
  const peakVus = maxVus(scenario);
  guardProd(name, peakVus);
  validateSessions(peakVus);
  if (CLICK_COUNT < 1 || CLICK_COUNT > 14) {
    throw new Error('CLICK_COUNT는 1~14여야 합니다 (1초 간격 × 60초 ≤ 900클릭 한도).');
  }

  return {
    scenarios: { [name]: scenario },
    thresholds: {
      'http_req_failed{name:clicks}': ['rate<0.01'],
      'http_req_duration{name:clicks}': ['p(95)<300', 'p(99)<1000'],
      // 한도 설계가 틀렸다는 뜻이고, 계속 보내면 계정이 24시간 막히므로 바로 멈춘다
      clicks_rate_limited: [{ threshold: 'count<1', abortOnFail: true }],
      clicks_forbidden: [{ threshold: 'count<1', abortOnFail: true }],
    },
  };
}

/** VU 자기 계정(tokens[VU 번호 - 1])으로 클릭 배치 1번을 보내고, 1초 간격이 되도록 남은 시간만 쉰다 */
export function clickOnce() {
  const token = tokenForVu(exec.vu.idInTest);
  const startedAt = Date.now();
  const res = http.post(
    `${BASE_URL}/api/v1/clicks`,
    JSON.stringify({ submissionId: crypto.randomUUID(), clickCount: CLICK_COUNT }),
    {
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      tags: { name: 'clicks' },
    },
  );

  if (res.status === 401) {
    exec.test.abort('클릭이 401입니다. 토큰이 만료됐거나 다른 서버에서 발급했습니다. tokens.js를 다시 실행하세요.');
  }
  if (res.status === 429) rateLimited.add(1);
  if (res.status === 403) forbidden.add(1);

  check(res, {
    'status 200': (r) => r.status === 200,
    'code SUCCESS': (r) => r.status === 200 && r.json('code') === 'SUCCESS',
  });

  const elapsed = (Date.now() - startedAt) / 1000;
  sleep(Math.max(0, PACE_SECONDS - elapsed));
}
