// 클릭·공격·지원 테스트에 쓸 연합 50개를 만든다. tokens.js 다음, smoke.js·load.js보다 먼저 실행한다.
//
// 학교 순서(universities.csv)로 2곳씩 묶는다: 1·2번, 3·4번, … 99·100번 학교.
// 짝마다 앞 학교의 1번 계정이 연합을 만들고 → 뒤 학교의 1번 계정이 가입 신청 → 앞 학교 계정이 승인한다.
// 이미 그 짝으로 연합이 있으면 건너뛴다. 한쪽만 다른 연합에 있으면 바로 멈춘다.
//
//   k6 run -e BASE_URL=... -e PER_UNIVERSITY=50 -e MIXED_TEST_ENV=1 perf/scenarios/combat/alliances.js
import http from 'k6/http';
import { BASE_URL } from '../../lib/config.js';
import { PAIRS, currentPair, guardCombatEnv, loadSchoolIds, pairAt, schoolId } from '../../lib/combat.js';
import { tokenForVu } from '../../lib/sessions.js';

/** 연합 유지 시간(6~72시간). 테스트가 끝난 뒤 이 시간이 지나면 만료된다 */
const HOURS = Number(__ENV.ALLIANCE_HOURS || 72);

guardCombatEnv('alliances', 0);
loadSchoolIds();
if (!Number.isInteger(HOURS) || HOURS < 6 || HOURS > 72) {
  throw new Error('ALLIANCE_HOURS는 6~72 범위의 정수여야 합니다.');
}

export const options = {
  scenarios: { alliances: { executor: 'shared-iterations', vus: 1, iterations: 1 } },
  setupTimeout: '10m',
};

function call(method, path, schoolIndex, body) {
  // VU n(1~100)은 n번 학교의 1번 계정이다 (lib/accounts.js)
  const res = http.request(method, `${BASE_URL}${path}`, body ? JSON.stringify(body) : null, {
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenForVu(schoolIndex + 1)}` },
    tags: { name: 'setup' },
  });
  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`${method} ${path} 실패 (학교 ${schoolId(schoolIndex)}): HTTP ${res.status} ${res.body}`);
  }
  return res.json('data');
}

export function setup() {
  let created = 0;
  for (let k = 0; k < PAIRS; k++) {
    if (currentPair(k)) continue;

    const [a, b] = pairAt(k);
    const alliance = call('POST', '/api/v1/alliances', a, { name: `perf-${schoolId(a)}-${schoolId(b)}`, durationHours: HOURS });
    const application = call('POST', `/api/v1/alliances/${alliance.id}/applications`, b);
    call('PATCH', `/api/v1/alliances/applications/${application.id}/approve`, a);
    if (!currentPair(k)) {
      throw new Error(`연합 ${alliance.id}를 만들었지만 학교 ${schoolId(a)}·${schoolId(b)}가 같은 연합으로 보이지 않습니다.`);
    }
    created++;
  }
  console.log(`[alliances] 새로 만든 연합 ${created}개, 이미 있던 연합 ${PAIRS - created}개`);
}

export default function () {}
