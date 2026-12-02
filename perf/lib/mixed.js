import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Counter, Rate } from 'k6/metrics';
import { BASE_URL, isProd } from './config.js';
import { PACE_SECONDS, tokenForVu, universityIdForVu, validateSessions } from './sessions.js';

const CLICK_COUNT = Number(__ENV.CLICK_COUNT || 12);
const TARGETS_FILE = __ENV.TARGETS_FILE || import.meta.resolve('../data/attack-targets.csv');
const attackShare = new Rate('mixed_attack_request_share');
const zeroDamage = new Counter('mixed_attack_zero_damage');
const successes = new Counter('mixed_successful_requests');

function readTargets() {
  let rows;
  try {
    rows = open(TARGETS_FILE).trim().split(/\r?\n/);
  } catch (error) {
    throw new Error(`대상 파일(${TARGETS_FILE})을 읽지 못했습니다. export-attack-targets.sh를 먼저 실행하세요. (${error})`);
  }
  const targets = new Map();
  for (const row of rows) {
    const fields = row.split(',');
    const [source, target] = fields.map(Number);
    if (fields.length !== 2 || ![source, target].every((id) => Number.isSafeInteger(id) && id > 0)
        || source === target || targets.has(source)) {
      throw new Error('대상 파일은 학교별로 중복 없이 서로 다른 실제 학교 ID를 source_id,target_id 형식으로 넣어야 합니다.');
    }
    targets.set(source, target);
  }
  return targets;
}

let accounts;

export function mixedOptions(scenario, runtimeMinutes) {
  if (isProd(BASE_URL)) {
    throw new Error('클릭·공격 혼합 테스트는 운영에서 실행할 수 없습니다.');
  }
  if (__ENV.MIXED_TEST_ENV !== '1') {
    throw new Error('격리된 환경임을 확인한 뒤 -e MIXED_TEST_ENV=1을 붙여 실행하세요.');
  }

  const peakVus = scenario.vus ?? Math.max(...scenario.stages.map(({ target }) => target));
  if (!Number.isInteger(peakVus) || peakVus < 2 || peakVus % 2 !== 0) {
    throw new Error('혼합 테스트의 최대 VU 수는 2 이상의 짝수여야 합니다.');
  }
  validateSessions(peakVus, runtimeMinutes);
  if (!Number.isInteger(CLICK_COUNT) || CLICK_COUNT < 1 || CLICK_COUNT > 14) {
    throw new Error('CLICK_COUNT는 1~14 범위의 정수여야 합니다.');
  }
  // 전체 계정 검사와 대상 매핑은 VU마다 반복하지 않는다.
  accounts = new SharedArray('mixed-accounts', () => {
    const targets = readTargets();
    return Array.from({ length: peakVus }, (_, index) => {
      const vu = index + 1;
      const source = universityIdForVu(vu);
      const target = targets.get(source);
      if (target === undefined || !tokenForVu(vu)) {
        throw new Error(`VU ${vu}의 토큰 또는 학교 ${source}의 공격 대상이 없습니다.`);
      }
      return { source, target };
    });
  });

  return {
    scenarios: { mixed: scenario },
    summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
    thresholds: {
      mixed_attack_request_share: ['rate>=0.48', 'rate<=0.52'],
      mixed_attack_zero_damage: ['count<1'],
      'mixed_successful_requests{name:clicks}': ['count>0'],
      'mixed_successful_requests{name:attacks}': ['count>0'],
      'checks{name:clicks}': ['rate>0.99'],
      'checks{name:attacks}': ['rate>0.99'],
      'http_req_duration{name:clicks}': ['p(95)<300', 'p(99)<1000'],
      'http_req_duration{name:attacks}': ['p(95)<300', 'p(99)<1000'],
    },
  };
}

export function mixedOnce() {
  const startedAt = Date.now();
  const vu = exec.vu.idInTest;
  // 홀수/짝수 VU가 다른 액션으로 시작하고, 각 VU 안에서는 한 번에 하나씩 교대한다.
  const attacking = (vu + exec.vu.iterationInScenario) % 2 === 0;
  const name = attacking ? 'attacks' : 'clicks';
  const tags = { name };
  const account = accounts[vu - 1];
  if (!account) exec.test.abort('설정한 VU 범위를 벗어났습니다. 최대 VU 수는 -e VUS로만 지정하세요.');
  const { source, target } = account;
  const payload = { submissionId: crypto.randomUUID(), clickCount: CLICK_COUNT };
  if (attacking) payload.targetUniversityId = target;

  attackShare.add(attacking);
  const res = http.post(`${BASE_URL}/api/v1/${name}`, JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenForVu(vu)}` },
    tags,
    redirects: 0,
  });
  if ([401, 403, 429].includes(res.status)) {
    exec.test.abort(`${name} HTTP ${res.status}: 토큰 또는 테스트 계정의 공유 요청·클릭 한도를 확인하세요.`);
  }

  let body;
  if (res.status === 200) {
    try {
      body = res.json();
    } catch {
      // JSON 계약을 지키지 않은 성공 응답도 실패율에 포함한다.
    }
  }
  const data = body?.data;
  const accepted = body?.code === 'SUCCESS' && data?.acceptedClicks === CLICK_COUNT;
  if (attacking) zeroDamage.add(Number(data?.damage === 0));
  const success = check(res, {
    'status 200 and action applied': (r) => r.status === 200 && accepted && (attacking
      ? data.targetUniversity?.id === target && Number.isSafeInteger(data.damage) && data.damage > 0
      : data.university?.id === source),
  }, tags);
  successes.add(Number(success), tags);
  sleep(Math.max(0, PACE_SECONDS - (Date.now() - startedAt) / 1000));
}
