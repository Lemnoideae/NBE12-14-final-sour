import { campusOnce, campusOptions } from '../../lib/campus.js';
import { validateSessions } from '../../lib/sessions.js';

const scenario = { executor: 'constant-vus', vus: 5, duration: '1m', gracefulStop: '0s' };
export const options = campusOptions({
  before: { ...scenario, startTime: '0s' },
  after: { ...scenario, startTime: '1m' },
}, 5);

export function setup() {
  validateSessions(5, 2);
}

export default campusOnce;
