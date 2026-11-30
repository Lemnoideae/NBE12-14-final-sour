package com.back.nbe1214finalsour.domain.payment.scheduler;

import com.back.nbe1214finalsour.domain.payment.service.PaymentService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.BDDMockito.then;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.mock;

class PaymentCleanupSchedulerTest {

    @Test
    @DisplayName("READY 만료가 실패해도 예외를 스케줄러 밖으로 던지지 않는다")
    void expireReadyOrdersDoesNotPropagateFailure() {
        // given
        PaymentService paymentService = mock(PaymentService.class);
        willThrow(new RuntimeException("DB 연결 실패")).given(paymentService).expireStaleReadyOrders();
        PaymentCleanupScheduler scheduler = new PaymentCleanupScheduler(paymentService);

        // when & then
        // 람다 안의 호출이 예외 없이 끝나는지 검사한다
        assertThatCode(scheduler::expireReadyOrders).doesNotThrowAnyException();
        then(paymentService).should().expireStaleReadyOrders();
    }

    @Test
    @DisplayName("IN_PROGRESS 정리가 실패해도 예외를 스케줄러 밖으로 던지지 않는다")
    void resolveInProgressOrdersDoesNotPropagateFailure() {
        // given
        PaymentService paymentService = mock(PaymentService.class);
        willThrow(new RuntimeException("DB 연결 실패")).given(paymentService).resolveStaleInProgressOrders();
        PaymentCleanupScheduler scheduler = new PaymentCleanupScheduler(paymentService);

        // when & then
        // 람다 안의 호출이 예외 없이 끝나는지 검사한다
        assertThatCode(scheduler::resolveInProgressOrders).doesNotThrowAnyException();
        then(paymentService).should().resolveStaleInProgressOrders();
    }
}
