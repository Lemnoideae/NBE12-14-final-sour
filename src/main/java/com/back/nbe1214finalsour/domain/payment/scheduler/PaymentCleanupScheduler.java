package com.back.nbe1214finalsour.domain.payment.scheduler;

import com.back.nbe1214finalsour.domain.payment.service.PaymentService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** scheduling.enabled가 true일 때 READY는 scheduling.payment-cleanup-delay, IN_PROGRESS는 scheduling.payment-in-progress-delay 주기로 정리한다. */
@Slf4j
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "scheduling.enabled", havingValue = "true")
public class PaymentCleanupScheduler {

    private final PaymentService paymentService;

    @Scheduled(
            initialDelayString = "${scheduling.payment-cleanup-delay}",
            fixedDelayString = "${scheduling.payment-cleanup-delay}"
    )
    public void expireReadyOrders() {
        try {
            int expired = this.paymentService.expireStaleReadyOrders();
            // 정리한 주문이 있을 시에만 로그 생성
            if (expired > 0){
                log.info("READY 주문 {}건 만료", expired);
            }
        }
        catch(Exception e){
            log.error("READY 주문 만료 실패, 다음 회차에 재시도", e);
        }
    }

    @Scheduled(
            initialDelayString = "${scheduling.payment-in-progress-delay}",
            fixedDelayString = "${scheduling.payment-in-progress-delay}"
    )
    public void resolveInProgressOrders() {
        try {
            int resolved = this.paymentService.resolveStaleInProgressOrders();
            // 확정한 주문이 있을 시에만 로그 생성
            if (resolved > 0) {
                log.info("IN_PROGRESS 주문 {}건 확정", resolved);
            }
        }
        catch (Exception e) {
            log.error("IN_PROGRESS 주문 확정 실패, 다음 회차에 재시도", e);
        }
    }

}
