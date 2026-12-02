package com.back.nbe1214finalsour.domain.payment.service;

import com.back.nbe1214finalsour.domain.payment.client.TossConfirmResult;
import com.back.nbe1214finalsour.domain.payment.client.TossPaymentsClient;
import com.back.nbe1214finalsour.domain.payment.entity.ChargeAmount;
import com.back.nbe1214finalsour.domain.payment.entity.Payment;
import com.back.nbe1214finalsour.domain.payment.entity.PaymentStatus;
import com.back.nbe1214finalsour.domain.payment.exception.PaymentConfirmRejectedException;
import com.back.nbe1214finalsour.domain.payment.repository.PaymentRepository;
import com.back.nbe1214finalsour.global.exception.BusinessException;
import com.back.nbe1214finalsour.global.exception.ErrorCode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

@Service
@RequiredArgsConstructor
@Slf4j
public class PaymentService {

    // READY 만료 기준 (주문 생성 시각부터).
    // 토스는 승인 유효시간 10분은 인증 시각부터 계산하므로 결제창에 머무는 시간까지 넉넉히 더해 30분으로 잡았다.
    private static final Duration READY_EXPIRE_AFTER = Duration.ofMinutes(30);

    // IN_PROGRESS 정리 기준 (IN_PROGRESS가 된 시각부터). 승인 요청은 최대 90초(연결 30초 + 읽기 60초) 걸리므로,
    // 그보다 길게 잡아 아직 토스 응답을 기다리는 요청은 건드리지 않는다
    private static final Duration IN_PROGRESS_RESOLVE_AFTER = Duration.ofMinutes(2);


    // IN_PROGRESS 정리 한 회차에 가져오는 최대 주문 수. 주문마다 토스 조회를 동시에 보내므로 이 값이 곧 토스로 나가는 동시 요청 수다.
    // 남은 주문은 다음 회차(1분 뒤)에 이어서 처리한다. 운영 중 조정할 수 있게 설정으로 뺐다 (application.yaml 참고)
    @Value("${scheduling.payment-in-progress-limit}")
    private int inProgressResolveLimit;

    private final PaymentRepository paymentRepository;
    private final PaymentConfirmTxService paymentConfirmTxService;
    private final TossPaymentsClient tossPaymentsClient;
    private final Clock clock;


    // 충전 주문을 READY로 저장한다. 토스 호출은 없다 (프론트가 응답 값으로 결제창을 연다)
    @Transactional
    public Payment createOrder(Long userId, ChargeAmount chargeAmount) {
        return paymentRepository.save(Payment.ready(userId, chargeAmount));
    }

    // 결제창 실패를 기록한다. READY인 본인 주문만 ABORTED로 바뀐다 (조건은 abortIfReady 쿼리에 있다)
    // @Modifying 쿼리는 트랜잭션이 필요하다. 리포지토리가 열어 주지 않으므로 여기서 연다
    @Transactional
    public void recordFail(Long userId, String orderId, String code, String message) {
        int updated = paymentRepository.abortIfReady(orderId, userId, code, message);
        if (updated == 1) {
            return;
        }
        // 0행: 왜 안 바뀌었는지 조회해서 가린다
        checkWhyNotAborted(userId, orderId);
    }

    // 실패 기록 UPDATE가 0행일 때 이유를 가려 알맞은 예외를 던진다
    private void checkWhyNotAborted(Long userId, String orderId) {
        // 주문이 없으면 404 (람다는 값이 없을 때만 실행되어 예외를 만든다)
        Payment payment = paymentRepository.findByOrderId(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.PAY_ORDER_NOT_FOUND));
        // 남의 주문도 존재를 숨기고 같은 404. 상태보다 먼저 확인해야 남의 ABORTED 주문에 200을 주지 않는다
        // userId는 Long이라 == 대신 equals로 값을 비교한다
        if (!payment.getUserId().equals(userId)) {
            throw new BusinessException(ErrorCode.PAY_ORDER_NOT_FOUND);
        }
        // 이미 ABORTED면 앞선 실패 기록이 반영된 것이다 (failUrl 새로고침 등). 멱등하게 성공으로 끝낸다 (결정 1)
        // 첫 기록의 code·message는 UPDATE가 0행이라 그대로 남는다
        if (payment.getStatus() == PaymentStatus.ABORTED) {
            return;
        }
        // 0행인데 본인 READY 주문이면 UPDATE 쿼리 자체가 잘못된 것이다 (예: WHERE의 상태 문자열 오타). 숨기지 않고 500으로 드러낸다
        if (payment.getStatus() == PaymentStatus.READY) {
            throw new IllegalStateException("READY 주문인데 실패 기록 UPDATE가 0행: orderId=" + orderId);
        }
        // 그 외(IN_PROGRESS·DONE·EXPIRED·CANCELED)는 이미 다른 결과가 난 주문이다
        throw new BusinessException(ErrorCode.PAY_ALREADY_PROCESSED);
    }


    public PaymentConfirmResult confirmPayment(Long userId, String orderId, long amount, String paymentKey){
        // 트렌젝션 1: 주문 검증과 IN_PROGRESS로 변경
        Optional<PaymentConfirmResult> decided = paymentConfirmTxService.startConfirm(userId, orderId, paymentKey, amount);
        if (decided.isPresent()) {
            // 같은 요청이 다시 왔다 (DONE이면 저장된 결과, IN_PROGRESS면 확인 중). 토스를 부르지 않는다
            return decided.get();
        }

        // 토스 승인 요청 (트랜잭션 밖)
        TossConfirmResult result = tossPaymentsClient.confirm(paymentKey, orderId, amount);

        // 결과를 모르면 충전하지 않고 확인 중(202)으로 응답한다. 확정은 스케줄러가 한다
        if (result.type() == TossConfirmResult.Type.UNKNOWN) {
            log.warn("토스 승인 결과 모름, 확인 중으로 응답: orderId={}, code={}, reason={}",
                    orderId, result.code(), result.message());
            return new PaymentConfirmResult(orderId);
        }

        // 승인됨: DONE 저장, 잔액 충전, 원장 기록 (tx2)
        if (result.type() == TossConfirmResult.Type.APPROVED) {
            return paymentConfirmTxService.completeConfirm(orderId, result.method(), result.approvedAt());
        }

        // 거절: 주문을 실패로 닫고, 토스 거절 사유를 담은 예외를 던진다 → 400
        if (result.type() == TossConfirmResult.Type.REJECTED) {
            paymentConfirmTxService.abortConfirm(orderId, result.code(), result.message());
            log.info("토스 승인 거절: orderId={}, code={}", orderId, result.code());
            throw new PaymentConfirmRejectedException(result.code(), result.message());
        }

        // 키 오류: 우리 설정 문제라 사용자에게 내부 사유를 보이지 않고 500으로 응답한다
        if (result.type() == TossConfirmResult.Type.KEY_ERROR) {
            paymentConfirmTxService.abortConfirm(orderId, result.code(), result.message());
            log.error("토스 시크릿 키 설정 오류: code={}. TOSS_SECRET_KEY를 확인하세요", result.code());
            throw new BusinessException(ErrorCode.COMMON_INTERNAL_ERROR);
        }

        // 네 종류를 모두 처리했으므로 여기 오면 분류 코드에 새 종류가 생긴 것이다
        throw new IllegalStateException("처리하지 않은 토스 결과: " + result.type());
    }

    // 승인 API를 부르기 전 상태라 돈이 걸리지 않으므로 토스에 묻지 않고 바로 만료시킨다
    @Transactional
    public int expireStaleReadyOrders(){
        OffsetDateTime before = OffsetDateTime.now(clock).minus(READY_EXPIRE_AFTER);
        return this.paymentRepository.expireReadyBefore(before);
    }

    // 승인 결과를 모른 채 남은 IN_PROGRESS 주문을 토스에 조회해 확정한다. 확정한 건수를 돌려준다
    // 토스 호출이 있어 트랜잭션을 걸지 않는다. 반영은 PaymentConfirmTxService가 건마다 자기 트랜잭션으로 한다
    public int resolveStaleInProgressOrders() {
        OffsetDateTime before = OffsetDateTime.now(clock).minus(IN_PROGRESS_RESOLVE_AFTER);
        List<Payment> payments = this.paymentRepository.findInProgressUpdatedBefore(before, this.inProgressResolveLimit);

        // 주문마다 가상 스레드 하나로 토스 조회를 동시에 보낸다. try 블록이 끝날 때 close()가 모든 조회가 끝날 때까지 기다린다
        List<Future<TossConfirmResult>> lookups;
        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            lookups = payments.stream()
                    .map(payment -> executor.submit(() -> this.tossPaymentsClient.lookup(payment.getPaymentKey())))
                    .toList();
        }

        // DB 반영은 가상 스레드가 아니라 여기서 한 건씩 한다. 동시에 하면 커넥션 풀을 스케줄러가 다 차지할 수 있다
        int resolved = 0;
        for (int i = 0; i < payments.size(); i++) {
            String orderId = payments.get(i).getOrderId();
            Future<TossConfirmResult> lookup = lookups.get(i);
            if (lookup.state() != Future.State.SUCCESS) {
                // lookup이 잡지 않은 예외로 조회가 끝났다. 결과를 모르니 손대지 않고 다음 회차에 다시 묻는다
                log.error("IN_PROGRESS 조회 실패, 다음 회차에 재시도: orderId={}", orderId, lookup.exceptionNow());
                continue;
            }
            TossConfirmResult result = lookup.resultNow();
            try {
                if (applyLookupResult(orderId, result)) {
                    resolved++;
                }
            } catch (Exception e) {
                // 한 건의 DB 오류가 나머지 건을 막지 않도록 이 건만 건너뛴다. 그 주문은 IN_PROGRESS로 남아 다음 회차에 다시 처리된다
                log.error("IN_PROGRESS 확정 실패, 다음 회차에 재시도: orderId={}", orderId, e);
            }
        }
        return resolved;
    }

    // 조회 결과를 주문에 반영한다. 반영했으면 true
    private boolean applyLookupResult(String orderId, TossConfirmResult result) {
        return switch (result.type()) {
            case APPROVED -> {
                this.paymentConfirmTxService.completeConfirm(orderId, result.method(), result.approvedAt());
                yield true;
            }
            case REJECTED -> {
                // 토스가 실패·만료·취소로 확정한 결제. 돈이 나가지 않았으니 ABORTED로 닫고 이유를 남긴다
                this.paymentConfirmTxService.abortConfirm(orderId, result.code(), result.message());
                yield true;
            }
            case KEY_ERROR -> {
                // 우리 키 설정 문제라 결제 여부를 모른다. 닫지 않고 사람이 키를 고치게 남긴다
                log.error("토스 시크릿 키 설정 오류로 IN_PROGRESS 정리 보류: orderId={}, code={}. TOSS_SECRET_KEY를 확인하세요",
                        orderId, result.code());
                yield false;
            }
            case UNKNOWN -> false; // 결제 여부를 아직 모른다. 다음 회차에 다시 묻는다
        };
    }

    // 결제 상태 조회. 본인 주문을 찾아 그대로 돌려준다 (응답 DTO 변환은 컨트롤러)
    @Transactional(readOnly = true)
    public Payment getMyPayment(Long userId, String orderId) {
        Payment payment = this.paymentRepository.findByOrderId(orderId)
                .orElseThrow(() -> new BusinessException(ErrorCode.PAY_ORDER_NOT_FOUND));

        // 남의 주문도 없는 주문과 같은 404로 숨긴다. 다른 회원의 주문번호가 있다는 사실이 드러나지 않게 (승인·실패 기록과 같은 규칙)
        if (!payment.getUserId().equals(userId)) {
            throw new BusinessException(ErrorCode.PAY_ORDER_NOT_FOUND);
        }
        return payment;
    }

    // 결제 내역. 내 주문을 생성 시각 최신순으로 한 페이지 돌려준다 (응답 DTO 변환은 컨트롤러)
    // page·size 범위 검증은 컨트롤러가 한다 (page 0 이상, size 1~100)
    @Transactional(readOnly = true)
    public Page<Payment> getMyPayments(Long userId, int page, int size) {
        return this.paymentRepository.findByUserIdOrderByCreatedAtDescIdDesc(userId, PageRequest.of(page, size));
    }
}
