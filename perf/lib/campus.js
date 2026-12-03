import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';
import { BASE_URL, guardProd } from './config.js';
import { PACE_SECONDS, tokenForVu, universityIdForVu, validateSessions } from './sessions.js';

const partialFailure = new Rate('campus_partial_failure');
const names = ['activity', 'detail', 'effect', 'campus:activity', 'campus:activity+detail', 'campus:all'];

export function campusOptions(scenarios, maxVus, runtimeMinutes) {
  guardProd('campus', maxVus);
  validateSessions(maxVus, runtimeMinutes);
  for (let vu = 1; vu <= maxVus; vu++) {
    if (!tokenForVu(vu)) throw new Error(`VU ${vu}의 토큰이 없습니다.`);
    universityIdForVu(vu);
  }
  const thresholds = {
    'http_req_failed{scenario:before}': ['rate<0.01'],
    'http_req_failed{scenario:after}': ['rate<0.01'],
    'http_reqs{scenario:before}': ['count>=0'],
    'http_reqs{scenario:after}': ['count>=0'],
  };
  for (const name of names) thresholds[`http_req_duration{name:${name}}`] = ['p(95)<300'];
  return { scenarios, thresholds, summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(50)', 'p(95)', 'p(99)'] };
}

function inspectResponse(response, name, after) {
  if ([401, 403, 429].includes(response.status)) {
    exec.test.abort(`${name} HTTP ${response.status}: 토큰 또는 요청 한도를 확인하세요.`);
  }
  let body;
  try { body = response.json(); } catch { /* 잘못된 JSON은 검사 실패로 센다. */ }
  const hasData = body != null && Object.prototype.hasOwnProperty.call(body, 'data');
  check(response, { 'status 200 and data present': (r) => r.status === 200 && hasData }, { name });
  if (after) {
    const failed = body?.data?.failed;
    partialFailure.add(!Array.isArray(failed) || failed.length !== 0, { name });
  }
}

export function campusOnce() {
  const started = Date.now();
  const vu = exec.vu.idInTest;
  const iteration = exec.vu.iterationInScenario;
  const token = tokenForVu(vu);
  if (!token) exec.test.abort(`VU ${vu}의 토큰이 없습니다. VU 수를 옵션과 일치시키세요.`);
  const school = universityIdForVu(vu);
  const first = iteration === 0;
  // 첫 조회와 5초 주기는 독립적이므로 첫 조회 직후 상세가 다시 나갈 수 있다.
  const withDetail = first || (iteration + vu) % 5 === 0;
  const headers = { Authorization: `Bearer ${token}` };
  if (exec.scenario.name === 'before') {
    const requests = [{ method: 'GET', url: `${BASE_URL}/api/v1/universities/${school}/activity`, params: { headers, tags: { name: 'activity' }, redirects: 0 } }];
    if (withDetail) requests.push({ method: 'GET', url: `${BASE_URL}/api/v1/universities/${school}`, params: { headers, tags: { name: 'detail' }, redirects: 0 } });
    if (first) requests.push({ method: 'GET', url: `${BASE_URL}/api/v1/items/me/active`, params: { headers, tags: { name: 'effect' }, redirects: 0 } });
    const responses = requests.length === 1 ? [http.get(requests[0].url, requests[0].params)] : http.batch(requests);
    responses.forEach((response, index) => inspectResponse(response, requests[index].params.tags.name, false));
  } else if (exec.scenario.name === 'after') {
    const include = first ? 'activity,detail,effect' : withDetail ? 'activity,detail' : 'activity';
    const name = first ? 'campus:all' : withDetail ? 'campus:activity+detail' : 'campus:activity';
    const response = http.get(`${BASE_URL}/api/v1/campus/me?include=${include}`, { headers, tags: { name }, redirects: 0 });
    inspectResponse(response, name, true);
  } else {
    exec.test.abort(`알 수 없는 캠퍼스 시나리오: ${exec.scenario.name}`);
  }
  sleep(Math.max(0, PACE_SECONDS - (Date.now() - started) / 1000));
}
