import { SharedArray } from 'k6/data';
import { BASE_URL } from './config.js';
import { PER_UNIVERSITY, TOTAL_ACCOUNTS } from './accounts.js';

export const PACE_SECONDS = 1;
const TOKEN_MAX_AGE_MINUTES = 55; // 토큰 유효 시간은 60분
const TOKENS_FILE = __ENV.TOKENS_FILE || import.meta.resolve('../data/tokens.json');

function readTokensFile() {
  try {
    return JSON.parse(open(TOKENS_FILE));
  } catch (e) {
    throw new Error(`토큰 파일(${TOKENS_FILE})을 읽지 못했습니다. 먼저 perf/scenarios/clicks/tokens.js를 실행하세요. (${e})`);
  }
}

const tokenMeta = new SharedArray('token-meta', () => {
  const { baseUrl, perUniversity, issuedAt, tokens } = readTokensFile();
  return [{ baseUrl, perUniversity, issuedAt, count: tokens.length }];
})[0];
const tokens = new SharedArray('tokens', () => readTokensFile().tokens);
const universityIds = new SharedArray('token-university-ids', () => readTokensFile().universityIds ?? []);

export function validateSessions(maxVus, runtimeMinutes = 0) {
  if (!Number.isInteger(maxVus) || maxVus < 1 || maxVus > TOTAL_ACCOUNTS) {
    throw new Error(`최대 VU 수는 1~${TOTAL_ACCOUNTS} 범위의 정수여야 합니다. VUS나 PER_UNIVERSITY를 확인하세요.`);
  }
  if (tokenMeta.baseUrl !== BASE_URL) {
    throw new Error(`토큰은 ${tokenMeta.baseUrl}에서 발급했는데 BASE_URL은 ${BASE_URL}입니다. tokens.js를 같은 BASE_URL로 다시 실행하세요.`);
  }
  if (tokenMeta.perUniversity !== PER_UNIVERSITY) {
    throw new Error(`토큰은 PER_UNIVERSITY=${tokenMeta.perUniversity}로 발급했는데 지금은 ${PER_UNIVERSITY}입니다.`);
  }
  const ageMinutes = (Date.now() - tokenMeta.issuedAt) / 60000;
  if (!Number.isFinite(ageMinutes) || ageMinutes < 0 || ageMinutes + runtimeMinutes > TOKEN_MAX_AGE_MINUTES) {
    throw new Error('토큰 발급 시각이 잘못됐거나 테스트 종료 전에 만료될 수 있습니다. tokens.js를 다시 실행하세요.');
  }
  if (maxVus > tokenMeta.count) {
    throw new Error(`최대 VU 수(${maxVus})보다 토큰(${tokenMeta.count}개)이 적습니다. tokens.js의 VUS를 확인하세요.`);
  }
}

export function tokenForVu(vuId) {
  return tokens[vuId - 1];
}

export function universityIdForVu(vuId) {
  const id = universityIds[vuId - 1];
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new Error(`VU ${vuId}의 학교 ID가 없습니다. 최신 tokens.js로 토큰을 다시 발급하세요.`);
  }
  return id;
}
