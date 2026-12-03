// 크레딧 내역 API (CreditHistoryController, /api/v1/credits).
// 크레딧이 실제로 움직인 기록(원장)이다. 충전(CHARGE)은 결제 승인 완료, 사용(USE)은 크레딧 아이템 구매 때 생긴다.
import type { ApiClient } from './client';

/** CreditHistoryType.java */
export type CreditHistoryType = 'CHARGE' | 'USE';

/** CreditHistoryResponse.History. 사용(USE)이면 item, 충전(CHARGE)이면 orderId가 있고 나머지 하나는 null */
export interface CreditHistoryItem {
    creditHistoryId: number;
    type: CreditHistoryType;
    amount: number;
    balanceAfter: number;
    item: { id: number; name: string } | null;
    orderId: string | null;
    createdAt: string;
}

/** CreditHistoryResponse.java. 생성 시각 최신순 한 페이지와 현재 잔액 */
export interface CreditHistoryResponse {
    items: CreditHistoryItem[];
    page: number;
    size: number;
    totalCount: number;
    hasNext: boolean;
    creditBalance: number;
}

/** 내 크레딧 충전·사용 내역 한 페이지 (20건) */
export function getMyCreditHistory(client: ApiClient, page = 0, signal?: AbortSignal): Promise<CreditHistoryResponse> {
    return client.get('/credits/me/history', { query: { page, size: 20 }, signal });
}
