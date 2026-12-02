// 실행 대상과 운영 보호 장치. 모든 시나리오가 맨 먼저 이 파일을 불러온다.

export const BASE_URL = (__ENV.BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');

const PROD_DOMAIN = 'devcproject.cloud';

/** 운영 도메인(devcproject.cloud와 그 하위 도메인)이면 true */
export function isProd(url) {
  // k6에는 전역 URL이 없어 호스트를 직접 꺼낸다
  const match = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]*@)?([^:/?#]+)/i.exec(url);
  if (!match) throw new Error(`BASE_URL 형식이 잘못됐습니다: ${url}`);
  const host = match[1].toLowerCase().replace(/\.$/, '');
  return host === PROD_DOMAIN || host.endsWith(`.${PROD_DOMAIN}`);
}

/** 운영에서 허용하는 최대 VU 수. 운영 WAS(t4g.small 1대)가 버틸 수 있는 정도로 둔다 */
export const PROD_MAX_VUS = 5000;

/**
 * 실수로 운영에 부하를 주지 않게 막는다. 요청을 하나도 보내기 전에 init 단계에서 실행된다.
 * - 운영 주소는 ALLOW_PROD=1을 직접 붙여야 실행된다
 * - stress는 ALLOW_PROD=1이어도 운영에서 실행하지 않는다
 * - 운영에서는 VU를 PROD_MAX_VUS개까지만 쓴다
 * 실수를 막는 장치일 뿐, 의도적인 실행까지 막지는 않는다.
 */
export function guardProd(scenario, maxVus) {
  if (!isProd(BASE_URL)) return;

  if (__ENV.ALLOW_PROD !== '1') {
    throw new Error(`운영 서버(${BASE_URL})입니다. 의도한 거라면 -e ALLOW_PROD=1을 붙여 실행하세요.`);
  }
  if (scenario === 'stress') {
    throw new Error('stress는 운영에서 실행할 수 없습니다. 운영과 같은 사양의 별도 환경에서 실행하세요.');
  }
  if (maxVus > PROD_MAX_VUS) {
    throw new Error(`운영에서는 VU를 ${PROD_MAX_VUS}개까지만 쓸 수 있습니다 (지금 ${maxVus}개). -e VUS=${PROD_MAX_VUS} 이하로 실행하세요.`);
  }
}
