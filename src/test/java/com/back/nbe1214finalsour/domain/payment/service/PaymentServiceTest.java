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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.quality.Strictness;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.then;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PaymentServiceTest {

    private static final Long USER_ID = 1L;
    private static final Long OTHER_USER_ID = 2L;
    private static final String ORDER_ID = "b6f1e2d3-8a7c-4b5e-9f0a-1c2d3e4f5a6b";
    private static final String CODE = "PAY_PROCESS_CANCELED";
    private static final String MESSAGE = "사용자에 의해 결제가 취소되었습니다.";
    private static final String PAYMENT_KEY = "tgen_20261127160000AbCd1";
    private static final long AMOUNT = 5_000L;
    private static final String METHOD = "카드";
    private static final OffsetDateTime APPROVED_AT = OffsetDateTime.parse("2026-11-27T16:00:00+09:00");
    private static final Instant NOW = Instant.parse("2026-11-29T01:00:00Z");
    // 서비스가 넘기는 회차당 상한. 운영 설정 scheduling.payment-in-progress-limit의 기본값과 같게 둔다
    private static final int LIMIT = 50;

    @Spy
    private Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);

    @Mock
    private PaymentRepository paymentRepository;

    @Mock
    private PaymentConfirmTxService paymentConfirmTxService;

    @Mock
    private TossPaymentsClient tossPaymentsClient;

    @InjectMocks
    private PaymentService paymentService;

    @Test
    @DisplayName("주문을 만들면 그 회원·금액의 주문을 저장하고 저장 결과를 돌려준다")
    void createOrderSavesReadyPayment() {
        // given
        Payment stored = Payment.ready(1L, ChargeAmount.KRW_5000); // 리포지토리가 돌려줄 객체
        given(paymentRepository.save(any(Payment.class))).willReturn(stored);

        // when
        Payment result = paymentService.createOrder(1L, ChargeAmount.KRW_5000);

        // then
        ArgumentCaptor<Payment> captor = ArgumentCaptor.forClass(Payment.class);
        then(paymentRepository).should().save(captor.capture());
        assertThat(captor.getValue().getUserId()).isEqualTo(1L);
        assertThat(captor.getValue().getAmount()).isEqualTo(5_000L);
        assertThat(result).isSameAs(stored);
    }

    @Test
    @DisplayName("실패 기록 UPDATE가 1행이면 주문을 조회하지 않고 끝난다")
    void recordFailEndsWithoutLookupWhenUpdated() {
        // given
        given(paymentRepository.abortIfReady(ORDER_ID, USER_ID, CODE, MESSAGE)).willReturn(1);

        // when
        paymentService.recordFail(USER_ID, ORDER_ID, CODE, MESSAGE);

        // then
        then(paymentRepository).should().abortIfReady(ORDER_ID, USER_ID, CODE, MESSAGE);
        then(paymentRepository).shouldHaveNoMoreInteractions();
    }

    @Nested
    @DisplayName("실패 기록 UPDATE가 0행일 때")
    class WhenNotUpdated {

        @Test
        @DisplayName("주문이 없으면 PAY_ORDER_NOT_FOUND 예외를 던진다")
        void throwsNotFoundWhenOrderMissing() {
            // given
            given(paymentRepository.abortIfReady(ORDER_ID, USER_ID, CODE, MESSAGE)).willReturn(0);
            given(paymentRepository.findByOrderId(ORDER_ID)).willReturn(Optional.empty());

            // when & then
            // 람다 안의 호출이 던진 예외를 검사한다. extracting("errorCode")는 예외의 errorCode 필드를 이름으로 꺼낸다
            assertThatThrownBy(() -> paymentService.recordFail(USER_ID, ORDER_ID, CODE, MESSAGE))
                    .isInstanceOf(BusinessException.class)
                    .extracting("errorCode")
                    .isEqualTo(ErrorCode.PAY_ORDER_NOT_FOUND);
        }

        @Test
        @DisplayName("남의 주문이면 이미 ABORTED여도 PAY_ORDER_NOT_FOUND 예외를 던진다")
        void throwsNotFoundWhenOthersOrder() {
            // given
            given(paymentRepository.abortIfReady(ORDER_ID, USER_ID, CODE, MESSAGE)).willReturn(0);
            // 남의 주문인데 이미 ABORTED: 본인 확인보다 ABORTED 확인이 먼저면 200이 나가는 상황을 만든다
            // 올바른 코드는 상태를 읽지 않으므로, 이 목만 사용되지 않은 스텁을 허용(LENIENT)한다
            Payment othersAborted = mock(Payment.class, withSettings().strictness(Strictness.LENIENT));
            given(othersAborted.getUserId()).willReturn(OTHER_USER_ID);
            given(othersAborted.getStatus()).willReturn(PaymentStatus.ABORTED);
            given(paymentRepository.findByOrderId(ORDER_ID)).willReturn(Optional.of(othersAborted));

            // when & then
            // 람다 안의 호출이 던진 예외를 검사한다. extracting("errorCode")는 예외의 errorCode 필드를 이름으로 꺼낸다
            assertThatThrownBy(() -> paymentService.recordFail(USER_ID, ORDER_ID, CODE, MESSAGE))
                    .isInstanceOf(BusinessException.class)
                    .extracting("errorCode")
                    .isEqualTo(ErrorCode.PAY_ORDER_NOT_FOUND);
        }

        @ParameterizedTest(name = "{0}")
        @EnumSource(
                value = PaymentStatus.class,
                names = {"IN_PROGRESS", "DONE", "EXPIRED", "CANCELED"})
        @DisplayName("본인 주문이 READY도 ABORTED도 아니면 PAY_ALREADY_PROCESSED 예외를 던진다")
        void throwsAlreadyProcessedWhenNotReady(PaymentStatus status) {
            // given
            given(paymentRepository.abortIfReady(ORDER_ID, USER_ID, CODE, MESSAGE)).willReturn(0);
            Payment payment = mock(Payment.class);
            given(payment.getUserId()).willReturn(USER_ID);
            given(payment.getStatus()).willReturn(status);
            given(paymentRepository.findByOrderId(ORDER_ID)).willReturn(Optional.of(payment));

            // when & then
            // 람다 안의 호출이 던진 예외를 검사한다. extracting("errorCode")는 예외의 errorCode 필드를 이름으로 꺼낸다
            assertThatThrownBy(() -> paymentService.recordFail(USER_ID, ORDER_ID, CODE, MESSAGE))
                    .isInstanceOf(BusinessException.class)
                    .extracting("errorCode")
                    .isEqualTo(ErrorCode.PAY_ALREADY_PROCESSED);
        }

        @Test
        @DisplayName("본인 주문이 이미 ABORTED면 예외 없이 끝나고 기록을 다시 쓰지 않는다")
        void endsNormallyWhenAlreadyAborted() {
            // given
            given(paymentRepository.abortIfReady(ORDER_ID, USER_ID, CODE, MESSAGE)).willReturn(0);
            Payment payment = mock(Payment.class);
            given(payment.getUserId()).willReturn(USER_ID);
            given(payment.getStatus()).willReturn(PaymentStatus.ABORTED);
            given(paymentRepository.findByOrderId(ORDER_ID)).willReturn(Optional.of(payment));

            // when
            paymentService.recordFail(USER_ID, ORDER_ID, CODE, MESSAGE);

            // then
            then(paymentRepository).should().abortIfReady(ORDER_ID, USER_ID, CODE, MESSAGE);
            then(paymentRepository).should().findByOrderId(ORDER_ID);
            then(paymentRepository).shouldHaveNoMoreInteractions();
        }

        @Test
        @DisplayName("본인 주문이 READY인데 UPDATE가 0행이면 IllegalStateException을 던진다")
        void throwsIllegalStateWhenStillReady() {
            // given
            given(paymentRepository.abortIfReady(ORDER_ID, USER_ID, CODE, MESSAGE)).willReturn(0);
            // 실제 DB에서는 쿼리를 일부러 틀리지 않는 한 재현할 수 없어 목으로 만든다
            Payment payment = mock(Payment.class);
            given(payment.getUserId()).willReturn(USER_ID);
            given(payment.getStatus()).willReturn(PaymentStatus.READY);
            given(paymentRepository.findByOrderId(ORDER_ID)).willReturn(Optional.of(payment));

            // when & then
            // 람다 안의 호출이 던진 예외를 검사한다
            assertThatThrownBy(() -> paymentService.recordFail(USER_ID, ORDER_ID, CODE, MESSAGE))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining(ORDER_ID);
        }
    }

    @Nested
    @DisplayName("결제 승인을 요청할 때")
    class WhenConfirming {

        @Test
        @DisplayName("승인 시작이 이미 DONE인 결과를 돌려주면 토스를 부르지 않고 그 결과를 그대로 돌려준다")
        void returnsStoredResultWithoutCallingToss() {
            // given
            PaymentConfirmResult stored =
                    new PaymentConfirmResult(ORDER_ID, PaymentStatus.DONE, METHOD, APPROVED_AT, 5_000L, 12_000L);
            given(paymentConfirmTxService.startConfirm(USER_ID, ORDER_ID, PAYMENT_KEY, AMOUNT)).willReturn(Optional.of(stored));

            // when
            PaymentConfirmResult result = paymentService.confirmPayment(USER_ID, ORDER_ID, AMOUNT, PAYMENT_KEY);

            // then
            assertThat(result).isSameAs(stored);
            then(tossPaymentsClient).shouldHaveNoInteractions();
            then(paymentConfirmTxService).should(never()).completeConfirm(any(), any(), any());
        }

        @Test
        @DisplayName("승인 시작이 확인 중 결과를 돌려주면 토스를 부르지 않고 그 결과를 그대로 돌려준다")
        void returnsInProgressWithoutCallingTossWhenAlreadyInProgress() {
            // given: 같은 결제 키로 이미 진행 중인 주문에 다시 요청이 왔다
            PaymentConfirmResult inProgress = new PaymentConfirmResult(ORDER_ID);
            given(paymentConfirmTxService.startConfirm(USER_ID, ORDER_ID, PAYMENT_KEY, AMOUNT))
                    .willReturn(Optional.of(inProgress));

            // when
            PaymentConfirmResult result = paymentService.confirmPayment(USER_ID, ORDER_ID, AMOUNT, PAYMENT_KEY);

            // then
            assertThat(result).isSameAs(inProgress);
            then(tossPaymentsClient).shouldHaveNoInteractions();
            then(paymentConfirmTxService).should(never()).completeConfirm(any(), any(), any());
            then(paymentConfirmTxService).should(never()).abortConfirm(any(), any(), any());
        }

        @Test
        @DisplayName("토스가 승인하면 승인 완료 결과를 돌려준다")
        void completesWhenTossApproved() {
            // given
            given(paymentConfirmTxService.startConfirm(USER_ID, ORDER_ID, PAYMENT_KEY, AMOUNT))
                    .willReturn(Optional.empty());
            given(tossPaymentsClient.confirm(PAYMENT_KEY, ORDER_ID, AMOUNT))
                    .willReturn(new TossConfirmResult(TossConfirmResult.Type.APPROVED, METHOD, APPROVED_AT, null, null));
            PaymentConfirmResult done =
                    new PaymentConfirmResult(ORDER_ID, PaymentStatus.DONE, METHOD, APPROVED_AT, 5_000L, 12_000L);
            given(paymentConfirmTxService.completeConfirm(ORDER_ID, METHOD, APPROVED_AT)).willReturn(done);

            // when
            PaymentConfirmResult result = paymentService.confirmPayment(USER_ID, ORDER_ID, AMOUNT, PAYMENT_KEY);

            // then
            assertThat(result).isSameAs(done);
            then(paymentConfirmTxService).should(never()).abortConfirm(any(), any(), any());
        }

        @Test
        @DisplayName("토스 결과를 모르면 충전도 거절 기록도 하지 않고 IN_PROGRESS 결과를 돌려준다")
        void returnsInProgressWhenTossOutcomeUnknown() {
            // given
            given(paymentConfirmTxService.startConfirm(USER_ID, ORDER_ID, PAYMENT_KEY, AMOUNT))
                    .willReturn(Optional.empty());
            given(tossPaymentsClient.confirm(PAYMENT_KEY, ORDER_ID, AMOUNT))
                    .willReturn(new TossConfirmResult(TossConfirmResult.Type.UNKNOWN, null, null, null, "HTTP 500"));

            // when
            PaymentConfirmResult result = paymentService.confirmPayment(USER_ID, ORDER_ID, AMOUNT, PAYMENT_KEY);

            // then
            assertThat(result.orderId()).isEqualTo(ORDER_ID);
            assertThat(result.status()).isEqualTo(PaymentStatus.IN_PROGRESS);
            then(paymentConfirmTxService).should(never()).completeConfirm(any(), any(), any());
            then(paymentConfirmTxService).should(never()).abortConfirm(any(), any(), any());
        }

        @Test
        @DisplayName("토스가 거절하면 거절을 기록하고 토스 코드·메시지를 담은 거절 예외를 던진다")
        void abortsAndThrowsRejectedWhenTossRejected() {
            // given
            String tossCode = "REJECT_CARD_PAYMENT";
            String tossMessage = "한도초과 혹은 잔액부족으로 결제에 실패했습니다.";
            given(paymentConfirmTxService.startConfirm(USER_ID, ORDER_ID, PAYMENT_KEY, AMOUNT))
                    .willReturn(Optional.empty());
            given(tossPaymentsClient.confirm(PAYMENT_KEY, ORDER_ID, AMOUNT))
                    .willReturn(new TossConfirmResult(TossConfirmResult.Type.REJECTED, null, null, tossCode, tossMessage));

            // when & then
            // 람다 안의 호출이 던진 예외를 검사한다. extracting은 예외의 필드를 이름으로 꺼내고, containsExactly는 그 값들을 순서대로 비교한다
            assertThatThrownBy(() -> paymentService.confirmPayment(USER_ID, ORDER_ID, AMOUNT, PAYMENT_KEY))
                    .isInstanceOf(PaymentConfirmRejectedException.class)
                    .extracting("errorCode", "tossCode", "tossMessage")
                    .containsExactly(ErrorCode.PAY_CONFIRM_FAILED, tossCode, tossMessage);
            then(paymentConfirmTxService).should().abortConfirm(ORDER_ID, tossCode, tossMessage);
            then(paymentConfirmTxService).should(never()).completeConfirm(any(), any(), any());
        }

        @Test
        @DisplayName("토스 키 설정 오류면 거절을 기록하고 COMMON_INTERNAL_ERROR 예외를 던진다")
        void abortsAndThrowsInternalErrorWhenKeyError() {
            // given
            String tossCode = "UNAUTHORIZED_KEY";
            String tossMessage = "인증되지 않은 시크릿 키 혹은 클라이언트 키 입니다.";
            given(paymentConfirmTxService.startConfirm(USER_ID, ORDER_ID, PAYMENT_KEY, AMOUNT))
                    .willReturn(Optional.empty());
            given(tossPaymentsClient.confirm(PAYMENT_KEY, ORDER_ID, AMOUNT))
                    .willReturn(new TossConfirmResult(TossConfirmResult.Type.KEY_ERROR, null, null, tossCode, tossMessage));

            // when & then
            // 람다 안의 호출이 던진 예외를 검사한다. extracting("errorCode")는 예외의 errorCode 필드를 이름으로 꺼낸다
            // 거절 예외(400, 토스 사유 노출)가 아니라 일반 BusinessException이어야 우리 설정 오류가 사용자 탓으로 나가지 않는다
            assertThatThrownBy(() -> paymentService.confirmPayment(USER_ID, ORDER_ID, AMOUNT, PAYMENT_KEY))
                    .isInstanceOf(BusinessException.class)
                    .isNotInstanceOf(PaymentConfirmRejectedException.class)
                    .extracting("errorCode")
                    .isEqualTo(ErrorCode.COMMON_INTERNAL_ERROR);
            then(paymentConfirmTxService).should().abortConfirm(ORDER_ID, tossCode, tossMessage);
            then(paymentConfirmTxService).should(never()).completeConfirm(any(), any(), any());
        }

        @Test
        @DisplayName("승인 시작에서 예외가 나면 토스를 부르지 않고 그 예외를 그대로 던진다")
        void doesNotCallTossWhenStartFails() {
            // given
            given(paymentConfirmTxService.startConfirm(USER_ID, ORDER_ID, PAYMENT_KEY, AMOUNT))
                    .willThrow(new BusinessException(ErrorCode.PAY_AMOUNT_MISMATCH));

            // when & then
            // 람다 안의 호출이 던진 예외를 검사한다. extracting("errorCode")는 예외의 errorCode 필드를 이름으로 꺼낸다
            assertThatThrownBy(() -> paymentService.confirmPayment(USER_ID, ORDER_ID, AMOUNT, PAYMENT_KEY))
                    .isInstanceOf(BusinessException.class)
                    .extracting("errorCode")
                    .isEqualTo(ErrorCode.PAY_AMOUNT_MISMATCH);
            then(tossPaymentsClient).shouldHaveNoInteractions();
        }
    }

    @Test
    @DisplayName("READY 만료를 실행하면 현재 시각보다 30분 이전을 기준으로 만료 쿼리를 실행하고 만료 건수를 돌려준다")
    void expireStaleReadyOrdersUsesThirtyMinutesBeforeNow() {
        // given
        OffsetDateTime expectedBefore = OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC).minusMinutes(30);
        given(paymentRepository.expireReadyBefore(expectedBefore)).willReturn(3);

        // when
        int expired = paymentService.expireStaleReadyOrders();

        // then
        assertThat(expired).isEqualTo(3);
        then(paymentRepository).should().expireReadyBefore(expectedBefore);
    }

    @Nested
    @DisplayName("오래된 IN_PROGRESS 주문을 정리할 때")
    class WhenResolvingInProgress {

        // 서비스가 계산할 기준 시각: 고정 시계(NOW)에서 2분 전
        private final OffsetDateTime before = OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC).minusMinutes(2);

        // @InjectMocks는 @Value를 채우지 않으므로 설정값(상한)을 직접 넣는다
        @BeforeEach
        void setLimit() {
            ReflectionTestUtils.setField(paymentService, "inProgressResolveLimit", LIMIT);
        }

        // 리포지토리가 돌려줄 IN_PROGRESS 주문. 서비스는 주문번호와 결제 키만 읽는다
        private Payment inProgress(String orderId, String paymentKey) {
            Payment payment = mock(Payment.class);
            given(payment.getOrderId()).willReturn(orderId);
            given(payment.getPaymentKey()).willReturn(paymentKey);
            return payment;
        }

        @Test
        @DisplayName("토스 조회 결과가 APPROVED면 승인 완료로 반영하고 확정 건수를 돌려준다")
        void completesApprovedOrder() {
            // given
            Payment payment = inProgress(ORDER_ID, PAYMENT_KEY);
            given(paymentRepository.findInProgressUpdatedBefore(before, LIMIT)).willReturn(List.of(payment));
            given(tossPaymentsClient.lookup(PAYMENT_KEY))
                    .willReturn(new TossConfirmResult(TossConfirmResult.Type.APPROVED, METHOD, APPROVED_AT, null, null));

            // when
            int resolved = paymentService.resolveStaleInProgressOrders();

            // then
            assertThat(resolved).isEqualTo(1);
            then(paymentConfirmTxService).should().completeConfirm(ORDER_ID, METHOD, APPROVED_AT);
        }

        @Test
        @DisplayName("토스 조회 결과가 REJECTED면 토스 코드·메시지로 거절을 기록하고 확정 건수를 돌려준다")
        void abortsRejectedOrder() {
            // given
            Payment payment = inProgress(ORDER_ID, PAYMENT_KEY);
            given(paymentRepository.findInProgressUpdatedBefore(before, LIMIT)).willReturn(List.of(payment));
            given(tossPaymentsClient.lookup(PAYMENT_KEY)).willReturn(new TossConfirmResult(
                    TossConfirmResult.Type.REJECTED, null, null, "REJECT_CARD_COMPANY", "카드사에서 거절했습니다"));

            // when
            int resolved = paymentService.resolveStaleInProgressOrders();

            // then
            assertThat(resolved).isEqualTo(1);
            then(paymentConfirmTxService).should().abortConfirm(ORDER_ID, "REJECT_CARD_COMPANY", "카드사에서 거절했습니다");
        }

        @ParameterizedTest(name = "{0}")
        @EnumSource(value = TossConfirmResult.Type.class, names = {"UNKNOWN", "KEY_ERROR"})
        @DisplayName("토스 조회 결과가 UNKNOWN·KEY_ERROR면 주문을 그대로 두고 확정 건수에 넣지 않는다")
        void leavesOrderWhenOutcomeUnknownOrKeyError(TossConfirmResult.Type type) {
            // given
            Payment payment = inProgress(ORDER_ID, PAYMENT_KEY);
            given(paymentRepository.findInProgressUpdatedBefore(before, LIMIT)).willReturn(List.of(payment));
            given(tossPaymentsClient.lookup(PAYMENT_KEY)).willReturn(new TossConfirmResult(type, null, null, null, "사유"));

            // when
            int resolved = paymentService.resolveStaleInProgressOrders();

            // then
            assertThat(resolved).isZero();
            then(paymentConfirmTxService).shouldHaveNoInteractions();
        }

        @Test
        @DisplayName("한 주문의 반영이 실패해도 나머지 주문은 반영하고 성공한 건수만 돌려준다")
        void continuesWhenOneOrderFails() {
            // given
            Payment failing = inProgress(ORDER_ID, PAYMENT_KEY);
            Payment next = inProgress("order-2", "tgen_2");
            given(paymentRepository.findInProgressUpdatedBefore(before, LIMIT)).willReturn(List.of(failing, next));
            TossConfirmResult approved = new TossConfirmResult(TossConfirmResult.Type.APPROVED, METHOD, APPROVED_AT, null, null);
            given(tossPaymentsClient.lookup(PAYMENT_KEY)).willReturn(approved);
            given(tossPaymentsClient.lookup("tgen_2")).willReturn(approved);
            // 첫 주문의 반영에서 DB 오류가 났다고 정해 둔다
            given(paymentConfirmTxService.completeConfirm(ORDER_ID, METHOD, APPROVED_AT))
                    .willThrow(new RuntimeException("DB 오류"));

            // when
            int resolved = paymentService.resolveStaleInProgressOrders();

            // then
            assertThat(resolved).isEqualTo(1);
            then(paymentConfirmTxService).should().completeConfirm("order-2", METHOD, APPROVED_AT);
        }
        @Test
        @DisplayName("한 주문의 토스 조회가 예외로 끝나도 나머지 주문은 반영하고 성공한 건수만 돌려준다")
        void continuesWhenOneLookupThrows() {
            // given
            Payment failing = inProgress(ORDER_ID, PAYMENT_KEY);
            Payment next = inProgress("order-2", "tgen_2");
            given(paymentRepository.findInProgressUpdatedBefore(before, LIMIT)).willReturn(List.of(failing, next));
            // 첫 주문의 조회가 lookup이 잡지 않는 예외로 끝났다고 정해 둔다 (예: 승인 시각 형식이 달라 해석 실패)
            given(tossPaymentsClient.lookup(PAYMENT_KEY)).willThrow(new RuntimeException("응답 해석 실패"));
            given(tossPaymentsClient.lookup("tgen_2"))
                    .willReturn(new TossConfirmResult(TossConfirmResult.Type.APPROVED, METHOD, APPROVED_AT, null, null));

            // when
            int resolved = paymentService.resolveStaleInProgressOrders();

            // then
            assertThat(resolved).isEqualTo(1);
            then(paymentConfirmTxService).should().completeConfirm("order-2", METHOD, APPROVED_AT);
            then(paymentConfirmTxService).should(never()).completeConfirm(eq(ORDER_ID), any(), any());
        }
    }

    @Nested
    @DisplayName("결제 상태를 조회할 때")
    class WhenGettingPayment {

        @Test
        @DisplayName("본인 주문이면 그 주문을 돌려준다")
        void returnsOwnPayment() {
            // given
            Payment stored = Payment.ready(USER_ID, ChargeAmount.KRW_5000);
            given(paymentRepository.findByOrderId(stored.getOrderId())).willReturn(Optional.of(stored));

            // when
            Payment result = paymentService.getMyPayment(USER_ID, stored.getOrderId());

            // then
            assertThat(result).isSameAs(stored);
        }

        @Test
        @DisplayName("주문이 없으면 PAY_ORDER_NOT_FOUND 예외를 던진다")
        void throwsWhenOrderNotFound() {
            // given
            given(paymentRepository.findByOrderId(ORDER_ID)).willReturn(Optional.empty());

            // when & then
            assertThatThrownBy(() -> paymentService.getMyPayment(USER_ID, ORDER_ID))
                    .isInstanceOf(BusinessException.class)
                    .extracting("errorCode")
                    .isEqualTo(ErrorCode.PAY_ORDER_NOT_FOUND);
        }

        @Test
        @DisplayName("남의 주문이면 PAY_ORDER_NOT_FOUND 예외를 던진다")
        void throwsWhenOrderOfOtherUser() {
            // given
            Payment othersOrder = Payment.ready(OTHER_USER_ID, ChargeAmount.KRW_5000);
            given(paymentRepository.findByOrderId(othersOrder.getOrderId())).willReturn(Optional.of(othersOrder));

            // when & then
            assertThatThrownBy(() -> paymentService.getMyPayment(USER_ID, othersOrder.getOrderId()))
                    .isInstanceOf(BusinessException.class)
                    .extracting("errorCode")
                    .isEqualTo(ErrorCode.PAY_ORDER_NOT_FOUND);
        }

    }

    @Test
    @DisplayName("결제 내역을 조회하면 요청한 페이지·크기로 내 주문을 최신순 조회한 결과를 그대로 돌려준다")
    void getMyPaymentsReturnsRepositoryPage() {
        // given: 2번째 페이지(page 1), 크기 10. 내용 1건이 2번째 페이지에 있으려면 전체는 11건이어야 앞뒤가 맞는다
        PageRequest pageRequest = PageRequest.of(1, 10);
        Page<Payment> stored = new PageImpl<>(List.of(Payment.ready(USER_ID, ChargeAmount.KRW_5000)), pageRequest, 11);
        given(paymentRepository.findByUserIdOrderByCreatedAtDescIdDesc(USER_ID, pageRequest)).willReturn(stored);

        // when
        Page<Payment> result = paymentService.getMyPayments(USER_ID, 1, 10);

        // then
        assertThat(result).isSameAs(stored);
    }
}
