import { mixedOnce, mixedOptions } from '../../lib/mixed.js';

const vus = Number(__ENV.VUS || 50);

export const options = mixedOptions({
  executor: 'ramping-vus',
  startVUs: 0,
  stages: [
    { duration: '2m', target: vus },
    { duration: '10m', target: vus },
    { duration: '30s', target: 0 },
  ],
  gracefulRampDown: '5s',
  gracefulStop: '5s',
}, 13);

export default mixedOnce;
