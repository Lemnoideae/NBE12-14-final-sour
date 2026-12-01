package com.back.nbe1214finalsour.domain.payment.dto;

import com.back.nbe1214finalsour.domain.payment.entity.Payment;
import com.back.nbe1214finalsour.domain.payment.entity.PaymentStatus;
import com.back.nbe1214finalsour.global.time.ClockConfig;
import io.swagger.v3.oas.annotations.media.Schema;
import org.jspecify.annotations.Nullable;
import org.springframework.data.domain.Page;

import java.time.OffsetDateTime;
import java.util.List;

// 결제 내역 응답 (200). 내 주문을 생성 시각 최신순으로. 시각은 팀 규칙대로 KST로 바꿔 응답한다
public record PaymentHistoryResponse(
        List<Item> items,
        int page,
        int size,
        long totalCount,
        boolean hasNext) {

    public PaymentHistoryResponse(Page<Payment> payments) {
        this(
                payments.getContent().stream().map(Item::new).toList(),
                payments.getNumber(),
                payments.getSize(),
                payments.getTotalElements(),
                payments.hasNext()
        );
    }

    // 결제수단은 DONE·CANCELED일 때만 있다
    @Schema(name = "PaymentHistoryItem")
    public record Item(
            String orderId,
            String orderName,
            long amount,
            PaymentStatus status,
            @Nullable String method,
            OffsetDateTime createdAt) {

        public Item(Payment payment) {
            this(
                    payment.getOrderId(),
                    payment.getOrderName(),
                    payment.getAmount(),
                    payment.getStatus(),
                    payment.getMethod(),
                    payment.getCreatedAt().atZoneSameInstant(ClockConfig.KST).toOffsetDateTime()
            );
        }
    }
}