// 토스 결제위젯 설정. 결제 인증은 사용자가 토스 결제창에서 하고, 결제 승인은 우리 백엔드가 한다 (payments.ts)

/**
 * `VITE_TOSS_CLIENT_KEY` (결제위젯 연동 키 test_gck_ / live_gck_). 백엔드 TOSS_SECRET_KEY(gsk)와 같은 상점의 키여야 한다.
 * 없으면 null. Pass `import.meta.env`; tests pass a plain object.
 */
export function resolveTossClientKey(env: Readonly<Record<string, unknown>> | undefined = import.meta.env): string | null {
  const value = env?.VITE_TOSS_CLIENT_KEY;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
