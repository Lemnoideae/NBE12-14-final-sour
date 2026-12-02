package com.back.nbe1214finalsour.domain.credit.dto;

import com.back.nbe1214finalsour.domain.credit.entity.CreditHistoryType;
import com.back.nbe1214finalsour.domain.credit.repository.CreditHistoryRow;
import com.back.nbe1214finalsour.domain.credit.service.CreditHistoryResult;
import com.back.nbe1214finalsour.global.time.ClockConfig;
import org.jspecify.annotations.Nullable;
import org.springframework.data.domain.Page;

import java.time.OffsetDateTime;
import java.util.List;

// 크레딧 내역 응답 (200). 내 내역을 생성 시각 최신순으로, 현재 잔액과 함께. 시각은 팀 규칙대로 KST로 바꿔 응답한다
public record CreditHistoryResponse(
        List<History> items,
        int page,
        int size,
        long totalCount,
        boolean hasNext,
        long creditBalance) {

    public CreditHistoryResponse(CreditHistoryResult result) {
        this(result.histories(), result.creditBalance());
    }

    private CreditHistoryResponse(Page<CreditHistoryRow> histories, long creditBalance) {
        this(
                histories.getContent().stream().map(History::new).toList(),
                histories.getNumber(),
                histories.getSize(),
                histories.getTotalElements(),
                histories.hasNext(),
                creditBalance
        );
    }

    // 사용(USE)이면 item, 충전(CHARGE)이면 orderId가 있고 나머지 하나는 null
    public record History(
            Long creditHistoryId,
            CreditHistoryType type,
            long amount,
            long balanceAfter,
            @Nullable ItemSummary item,
            @Nullable String orderId,
            OffsetDateTime createdAt) {

        public History(CreditHistoryRow row) {
            this(
                    row.creditHistoryId(),
                    row.type(),
                    row.amount(),
                    row.balanceAfter(),
                    row.itemId() == null ? null : new ItemSummary(row.itemId(), row.itemName()),
                    row.orderId(),
                    row.createdAt().atZoneSameInstant(ClockConfig.KST).toOffsetDateTime()
            );
        }
    }

    public record ItemSummary(Long id, String name) {
    }
}