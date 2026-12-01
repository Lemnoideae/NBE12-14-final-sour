package com.back.nbe1214finalsour.domain.payment.dto;

import com.back.nbe1214finalsour.domain.payment.entity.Payment;
import com.back.nbe1214finalsour.domain.payment.entity.PaymentStatus;
import com.back.nbe1214finalsour.global.time.ClockConfig;
import org.jspecify.annotations.Nullable;

import java.time.OffsetDateTime;

// 결제 상태 조회 응답 (200). 시각은 팀 규칙대로 KST로 바꿔 응답한다
// 상태에 따라 비어 있는 값이 있다: 결제수단·승인 시각은 DONE·CANCELED일 때, 취소 시각은 CANCELED일 때, 실패 코드·메시지는 ABORTED일 때만 있다
public record PaymentStatusResponse(
        String orderId,
        String orderName,
        long amount,
        PaymentStatus status,
        @Nullable String method,
        @Nullable OffsetDateTime approvedAt,
        @Nullable OffsetDateTime canceledAt,
        @Nullable String failCode,
        @Nullable String failMessage) {

    public PaymentStatusResponse(Payment payment) {
        this(
                payment.getOrderId(),
                payment.getOrderName(),
                payment.getAmount(),
                payment.getStatus(),
                payment.getMethod(),
                toKst(payment.getApprovedAt()),
                toKst(payment.getCanceledAt()),
                payment.getFailCode(),
                payment.getFailMessage()
        );
    }

    // 값이 없으면 null 그대로, 있으면 같은 순간의 KST 시각으로 바꾼다
    private static @Nullable OffsetDateTime toKst(@Nullable OffsetDateTime time) {
        if (time == null) {
            return null;
        }
        return time.atZoneSameInstant(ClockConfig.KST).toOffsetDateTime();
    }
}