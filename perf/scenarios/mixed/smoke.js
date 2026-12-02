import { mixedOnce, mixedOptions } from '../../lib/mixed.js';

export const options = mixedOptions({
  executor: 'constant-vus',
  vus: 6,
  duration: '1m',
  gracefulStop: '5s',
}, 2);

export default mixedOnce;
