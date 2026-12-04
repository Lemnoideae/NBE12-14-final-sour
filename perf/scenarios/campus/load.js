import { campusOnce, campusOptions } from '../../lib/campus.js';
import { validateSessions } from '../../lib/sessions.js';

const vus = Number(__ENV.VUS ?? 300);
if (!Number.isInteger(vus) || vus < 1) throw new Error('VUS는 1 이상의 정수여야 합니다.');
const order = __ENV.ORDER || 'before-first';
if (!['before-first', 'after-first'].includes(order)) throw new Error('ORDER는 before-first 또는 after-first여야 합니다.');
const scenario = {
  executor: 'ramping-vus', startVUs: 0,
  stages: [{ duration: '2m', target: vus }, { duration: '10m', target: vus }, { duration: '30s', target: 0 }],
  gracefulRampDown: '0s', gracefulStop: '0s',
};
export const options = campusOptions({
  before: { ...scenario, startTime: order === 'after-first' ? '17m30s' : '0s' },
  after: { ...scenario, startTime: order === 'after-first' ? '0s' : '17m30s' },
}, vus);

export function setup() {
  validateSessions(vus, 31);
}

export default campusOnce;
