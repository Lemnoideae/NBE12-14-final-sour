// 부하 테스트 계정 (서버의 PerfAccountInitializer가 만든다).
// 공개 학교 100곳 × 학교당 PER_UNIVERSITY개, 비밀번호는 모두 DEV_ACCOUNT_PASSWORD.
// 이메일은 학교 도메인에서 만든다: catholic.ac.kr → catholic1@catholic.ac.kr, student.kyungnam.ac.kr → kyungnam1@kyungnam.ac.kr
import { SharedArray } from 'k6/data';

export const UNIVERSITIES = 100;
/** 서버의 DEV_ACCOUNT_DEMO_COUNT와 같게 준다 */
export const PER_UNIVERSITY = Number(__ENV.PER_UNIVERSITY || 50);
export const TOTAL_ACCOUNTS = UNIVERSITIES * PER_UNIVERSITY;

// perf/bin/export-universities.sh가 만든다. 한 줄에 도메인 하나, 학교 번호 순
const domains = new SharedArray('university-domains', () =>
  open(__ENV.DOMAINS_FILE || import.meta.resolve('../data/universities.csv'))
    .split('\n')
    .map((line) => line.trim().toLowerCase())
    .filter((line) => line.length > 0),
);

if (domains.length !== UNIVERSITIES) {
  throw new Error(`perf/data/universities.csv에 학교 도메인이 ${UNIVERSITIES}개 있어야 합니다 (지금 ${domains.length}개). perf/bin/export-universities.sh로 다시 뽑으세요.`);
}
if (!Number.isInteger(PER_UNIVERSITY) || PER_UNIVERSITY < 1) {
  throw new Error('PER_UNIVERSITY는 1 이상의 정수여야 합니다 (서버의 DEV_ACCOUNT_DEMO_COUNT).');
}

/** PerfAccountInitializer.email()과 같은 규칙 */
export function perfEmail(domain, accountIndex) {
  const labels = domain.split('.');
  const suffixLength = domain.endsWith('.ac.kr') ? 2 : 1;
  const schoolAt = Math.max(0, labels.length - suffixLength - 1);
  return `${labels[schoolAt]}${accountIndex}@${labels.slice(schoolAt).join('.')}`;
}

/**
 * VU 번호(1부터)에 계정 하나를 고정한다. 학교를 번갈아 배정해서, VU가 적을 때도 100곳에 고르게 퍼진다.
 * VU 1 → 1번 학교 1번 계정, VU 2 → 2번 학교 1번 계정, … VU 101 → 1번 학교 2번 계정
 */
export function accountForVu(vuId) {
  const index = vuId - 1;
  const university = (index % UNIVERSITIES) + 1;
  const account = Math.floor(index / UNIVERSITIES) + 1;
  if (account > PER_UNIVERSITY) {
    throw new Error(`VU ${vuId}에 줄 계정이 없습니다 (계정 ${TOTAL_ACCOUNTS}개).`);
  }
  return { university, email: perfEmail(domains[university - 1], account) };
}
