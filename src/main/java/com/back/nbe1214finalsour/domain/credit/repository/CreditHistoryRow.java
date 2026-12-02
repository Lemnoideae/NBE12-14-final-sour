package com.back.nbe1214finalsour.domain.credit.repository;

import com.back.nbe1214finalsour.domain.credit.entity.CreditHistoryType;
import org.jspecify.annotations.Nullable;

import java.time.OffsetDateTime;

// 크레딧 내역 한 줄. credit_history에 사용(USE)이면 아이템 id·이름을, 충전(CHARGE)이면 주문번호를 붙인 조회 결과
// JPQL 생성자 표현식(SELECT new ...)으로 만든다. 숫자는 쿼리 결과 타입에 맞춰 Long으로 받는다
public record CreditHistoryRow(
        Long creditHistoryId,
        CreditHistoryType type,
        Long amount,
        Long balanceAfter,
        @Nullable Long itemId,
        @Nullable String itemName,
        @Nullable String orderId,
        OffsetDateTime createdAt) {
}