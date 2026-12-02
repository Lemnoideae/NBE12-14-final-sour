package com.back.nbe1214finalsour.domain.payment.repository;

import com.back.nbe1214finalsour.IntegrationTest;
import com.back.nbe1214finalsour.domain.payment.entity.ChargeAmount;
import com.back.nbe1214finalsour.domain.payment.entity.Payment;
import com.back.nbe1214finalsour.domain.payment.entity.PaymentStatus;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

@IntegrationTest
@Transactional
class PaymentRepositoryTest {

    private static final String PAYMENT_KEY = "tgen_20261127160000AbCd1";
    private static final OffsetDateTime EXPIRE_BEFORE = OffsetDateTime.parse("2026-11-29T10:00:00+09:00");
    // IN_PROGRESS 정리 상한. 운영 설정 scheduling.payment-in-progress-limit의 기본값과 같게 둔다
    private static final int IN_PROGRESS_LIMIT = 50;

    @Autowired
    private PaymentRepository paymentRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private EntityManager entityManager;

    private Long userId;

    @BeforeEach
    void setUp() {
        Long universityId = jdbcTemplate.queryForObject(
                "INSERT INTO university (name) VALUES ('결제테스트대') RETURNING id", Long.class);
        Long departmentId = jdbcTemplate.queryForObject(
                "INSERT INTO department (university_id, name) VALUES (?, '컴퓨터공학과') RETURNING id",
                Long.class,
                universityId);
        userId = jdbcTemplate.queryForObject("""
                INSERT INTO users (university_id, department_id, nickname, email, email_hash, password, approved_at)
                VALUES (?, ?, '결제유저', 'payment@test.com', ?, 'password', now())
                RETURNING id
                """, Long.class, universityId, departmentId, "a".repeat(64));
    }

    @Test
    @DisplayName("ready로 만든 주문을 저장하면 값이 그대로 읽히고 생성·수정 시각은 DB가 채운다")
    void savesReadyOrderWithDatabaseGeneratedTimes() {
        // given
        Payment payment = Payment.ready(userId, ChargeAmount.KRW_5000);

        // when
        Payment saved = paymentRepository.saveAndFlush(payment);
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        Payment found = paymentRepository.findById(saved.getId()).orElseThrow();
        assertThat(found.getOrderId()).isEqualTo(payment.getOrderId());
        assertThat(found.getOrderName()).isEqualTo("크레딧 5,000");
        assertThat(found.getUserId()).isEqualTo(userId);
        assertThat(found.getAmount()).isEqualTo(5_000L);
        assertThat(found.getStatus()).isEqualTo(PaymentStatus.READY);
        assertThat(found.getCreatedAt()).isNotNull();
        assertThat(found.getUpdatedAt()).isNotNull();
    }

    @Test
    @DisplayName("본인의 READY 주문이면 ABORTED로 바꾸고 실패 코드·메시지를 남긴다")
    void abortIfReadyAbortsOwnReadyOrder() {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));

        // when
        int updated = paymentRepository.abortIfReady(
                payment.getOrderId(), userId, "PAY_PROCESS_CANCELED", "사용자에 의해 결제가 취소되었습니다.");
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        Payment found = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(updated).isEqualTo(1);
        assertThat(found.getStatus()).isEqualTo(PaymentStatus.ABORTED);
        assertThat(found.getFailCode()).isEqualTo("PAY_PROCESS_CANCELED");
        assertThat(found.getFailMessage()).isEqualTo("사용자에 의해 결제가 취소되었습니다.");
    }

    @Test
    @DisplayName("남의 READY 주문이면 바꾸지 않고 0을 돌려준다")
    void abortIfReadyIgnoresOthersOrder() {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        Long otherUserId = insertOtherUser();

        // when
        int updated = paymentRepository.abortIfReady(
                payment.getOrderId(), otherUserId, "PAY_PROCESS_CANCELED", "사용자에 의해 결제가 취소되었습니다.");
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        Payment found = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(updated).isZero();
        assertThat(found.getStatus()).isEqualTo(PaymentStatus.READY);
        assertThat(found.getFailCode()).isNull();
    }

    @ParameterizedTest(name = "{0}")
    @EnumSource(
            value = PaymentStatus.class,
            names = {"IN_PROGRESS", "DONE", "ABORTED", "EXPIRED", "CANCELED"})
    @DisplayName("READY가 아닌 주문이면 바꾸지 않고 0을 돌려준다")
    void abortIfReadyIgnoresNonReadyOrder(PaymentStatus status) {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        forceStatus(payment.getId(), status);
        entityManager.clear(); // JDBC로 바꾼 상태를 모르는 READY 엔티티를 컨텍스트에 남기지 않음

        // when
        int updated = paymentRepository.abortIfReady(
                payment.getOrderId(), userId, "PAY_PROCESS_CANCELED", "사용자에 의해 결제가 취소되었습니다.");
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        Payment found = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(updated).isZero();
        assertThat(found.getStatus()).isEqualTo(status);
        assertThat(found.getFailCode()).isNull();
    }

    @Test
    @DisplayName("메시지 없이 실패를 기록하면 코드만 저장하고 메시지는 NULL로 둔다")
    void abortIfReadySavesNullMessage() {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));

        // when
        int updated = paymentRepository.abortIfReady(payment.getOrderId(), userId, "PAY_PROCESS_CANCELED", null);
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        Payment found = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(updated).isEqualTo(1);
        assertThat(found.getFailMessage()).isNull();
        assertThat(found.getFailCode()).isEqualTo("PAY_PROCESS_CANCELED");
    }

    @Test
    @DisplayName("본인의 READY 주문이고 금액이 같으면 IN_PROGRESS로 바꾸고 결제 키를 저장한다")
    void startIfReadyStartsOwnReadyOrder() {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));

        // when
        int updated = paymentRepository.startIfReady(payment.getOrderId(), userId, 5_000L, PAYMENT_KEY);
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        Payment found = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(updated).isEqualTo(1);
        assertThat(found.getStatus()).isEqualTo(PaymentStatus.IN_PROGRESS);
        assertThat(found.getPaymentKey()).isEqualTo(PAYMENT_KEY);
    }

    @Test
    @DisplayName("남의 READY 주문이면 바꾸지 않고 0을 돌려준다")
    void startIfReadyIgnoresOthersOrder() {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        Long otherUserId = insertOtherUser();

        // when
        int updated = paymentRepository.startIfReady(payment.getOrderId(), otherUserId, 5_000L, PAYMENT_KEY);
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        Payment found = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(updated).isZero();
        assertThat(found.getStatus()).isEqualTo(PaymentStatus.READY);
        assertThat(found.getPaymentKey()).isNull();
    }

    @Test
    @DisplayName("금액이 주문 금액과 다르면 바꾸지 않고 0을 돌려준다")
    void startIfReadyIgnoresAmountMismatch() {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));

        // when
        int updated = paymentRepository.startIfReady(payment.getOrderId(), userId, 10_000L, PAYMENT_KEY);
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        Payment found = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(updated).isZero();
        assertThat(found.getStatus()).isEqualTo(PaymentStatus.READY);
        assertThat(found.getPaymentKey()).isNull();
    }

    @ParameterizedTest(name = "{0}")
    @EnumSource(
            value = PaymentStatus.class,
            names = {"IN_PROGRESS", "DONE", "ABORTED", "EXPIRED", "CANCELED"})
    @DisplayName("READY가 아닌 주문이면 승인을 시작하지 않고 0을 돌려준다")
    void startIfReadyIgnoresNonReadyOrder(PaymentStatus status) {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        forceStatus(payment.getId(), status);
        entityManager.clear(); // JDBC로 바꾼 상태를 모르는 READY 엔티티를 컨텍스트에 남기지 않음

        // when
        int updated = paymentRepository.startIfReady(payment.getOrderId(), userId, 5_000L, PAYMENT_KEY);
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        Payment found = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(updated).isZero();
        assertThat(found.getStatus()).isEqualTo(status);
        // DONE·CANCELED는 forceStatus가 넣은 다른 키가 남아 있으므로 null이 아니라 "이 키가 아님"을 확인한다
        assertThat(found.getPaymentKey()).isNotEqualTo(PAYMENT_KEY);
    }

    @Test
    @DisplayName("IN_PROGRESS 주문이면 DONE으로 바꾸고 결제수단과 승인 시각을 저장한다")
    void completeIfInProgressCompletesOrder() {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        paymentRepository.startIfReady(payment.getOrderId(), userId, 5_000L, PAYMENT_KEY); // DONE은 결제 키가 있어야 한다(ck_payment_done)
        OffsetDateTime approvedAt = OffsetDateTime.parse("2026-11-27T16:00:00+09:00");

        // when
        int updated = paymentRepository.completeIfInProgress(payment.getOrderId(), "카드", approvedAt);
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        Payment found = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(updated).isEqualTo(1);
        assertThat(found.getStatus()).isEqualTo(PaymentStatus.DONE);
        assertThat(found.getMethod()).isEqualTo("카드");
        assertThat(found.getApprovedAt().toInstant()).isEqualTo(approvedAt.toInstant()); // 오프셋이 달라도 같은 순간이면 통과
        assertThat(found.getPaymentKey()).isEqualTo(PAYMENT_KEY);
    }

    @ParameterizedTest(name = "{0}")
    @EnumSource(
            value = PaymentStatus.class,
            names = {"READY", "DONE", "ABORTED", "EXPIRED", "CANCELED"})
    @DisplayName("IN_PROGRESS가 아닌 주문이면 승인 완료로 바꾸지 않고 0을 돌려준다")
    void completeIfInProgressIgnoresOtherStatus(PaymentStatus status) {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        if (status != PaymentStatus.READY) { // READY는 만든 상태 그대로 둔다
            forceStatus(payment.getId(), status);
        }
        entityManager.clear(); // JDBC로 바꾼 상태를 모르는 READY 엔티티를 컨텍스트에 남기지 않음

        // when
        int updated = paymentRepository.completeIfInProgress(
                payment.getOrderId(), "카드", OffsetDateTime.parse("2026-11-27T16:00:00+09:00"));
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        Payment found = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(updated).isZero();
        assertThat(found.getStatus()).isEqualTo(status);
        assertThat(found.getMethod()).isNull();
    }

    @Test
    @DisplayName("IN_PROGRESS 주문이면 ABORTED로 바꾸고 토스 거절 코드·메시지를 저장한다")
    void abortIfInProgressAbortsOrder() {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        paymentRepository.startIfReady(payment.getOrderId(), userId, 5_000L, PAYMENT_KEY);

        // when
        int updated = paymentRepository.abortIfInProgress(
                payment.getOrderId(), "REJECT_CARD_PAYMENT", "한도초과 혹은 잔액부족으로 결제에 실패했습니다.");
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        Payment found = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(updated).isEqualTo(1);
        assertThat(found.getStatus()).isEqualTo(PaymentStatus.ABORTED);
        assertThat(found.getFailCode()).isEqualTo("REJECT_CARD_PAYMENT");
        assertThat(found.getFailMessage()).isEqualTo("한도초과 혹은 잔액부족으로 결제에 실패했습니다.");
    }

    @ParameterizedTest(name = "{0}")
    @EnumSource(
            value = PaymentStatus.class,
            names = {"READY", "DONE", "ABORTED", "EXPIRED", "CANCELED"})
    @DisplayName("IN_PROGRESS가 아닌 주문이면 거절로 바꾸지 않고 0을 돌려준다")
    void abortIfInProgressIgnoresOtherStatus(PaymentStatus status) {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        if (status != PaymentStatus.READY) { // READY는 만든 상태 그대로 둔다
            forceStatus(payment.getId(), status);
        }
        entityManager.clear(); // JDBC로 바꾼 상태를 모르는 READY 엔티티를 컨텍스트에 남기지 않음

        // when
        int updated = paymentRepository.abortIfInProgress(
                payment.getOrderId(), "REJECT_CARD_PAYMENT", "한도초과 혹은 잔액부족으로 결제에 실패했습니다.");
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        Payment found = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(updated).isZero();
        assertThat(found.getStatus()).isEqualTo(status);
        assertThat(found.getFailCode()).isNull();
    }

    @Test
    @DisplayName("기준 시각보다 먼저 만든 READY 주문만 EXPIRED로 바꾸고 바꾼 수를 돌려준다")
    void expireReadyBeforeExpiresOnlyOldReadyOrders() {
        // given
        Payment old1 = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        Payment old2 = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        Payment recent = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        setCreatedAt(old1.getId(), EXPIRE_BEFORE.minusMinutes(10));
        setCreatedAt(old2.getId(), EXPIRE_BEFORE.minusMinutes(1));
        setCreatedAt(recent.getId(), EXPIRE_BEFORE.plusMinutes(1));
        entityManager.clear(); // JDBC로 바꾼 값을 모르는 엔티티를 컨텍스트에 남기지 않음

        // when
        int updated = paymentRepository.expireReadyBefore(EXPIRE_BEFORE);
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        assertThat(updated).isEqualTo(2);
        assertThat(paymentRepository.findById(old1.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.EXPIRED);
        assertThat(paymentRepository.findById(old2.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.EXPIRED);
        assertThat(paymentRepository.findById(recent.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.READY);
    }

    @Test
    @DisplayName("생성 시각이 기준 시각과 같은 READY 주문은 만료하지 않는다")
    void expireReadyBeforeKeepsOrderCreatedExactlyAtBoundary() {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        setCreatedAt(payment.getId(), EXPIRE_BEFORE);
        entityManager.clear(); // JDBC로 바꾼 값을 모르는 엔티티를 컨텍스트에 남기지 않음

        // when
        int updated = paymentRepository.expireReadyBefore(EXPIRE_BEFORE);
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        assertThat(updated).isZero();
        assertThat(paymentRepository.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.READY);
    }

    // 다른 회원: 첫 회원과 같은 대학·학과로 만든다. 닉네임·이메일 해시는 유니크라 다른 테스트가 쓰지 않는 값을 쓴다
    private Long insertOtherUser() {
        return jdbcTemplate.queryForObject("""
                INSERT INTO users (university_id, department_id, nickname, email, email_hash, password, approved_at)
                SELECT university_id, department_id, '결제타인', 'payment-other@test.com', ?, 'password', now()
                  FROM users WHERE id = ?
                RETURNING id
                """, Long.class, "1".repeat(64), userId);
    }

    @ParameterizedTest(name = "{0}")
    @EnumSource(
            value = PaymentStatus.class,
            names = {"IN_PROGRESS", "DONE", "ABORTED", "EXPIRED", "CANCELED"})
    @DisplayName("READY가 아닌 주문은 기준 시각보다 오래됐어도 상태를 바꾸지 않는다")
    void expireReadyBeforeIgnoresNonReadyOrder(PaymentStatus status) {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        forceStatus(payment.getId(), status);
        setCreatedAt(payment.getId(), EXPIRE_BEFORE.minusMinutes(10));
        entityManager.clear(); // JDBC로 바꾼 값을 모르는 엔티티를 컨텍스트에 남기지 않음

        // when
        int updated = paymentRepository.expireReadyBefore(EXPIRE_BEFORE);
        entityManager.clear(); // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        assertThat(updated).isZero();
        assertThat(paymentRepository.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(status);
    }

    // READY가 아닌 상태로 바꾼다. DB 제약이 요구하는 컬럼을 같이 채운다
    // DONE: ck_payment_done (payment_key, approved_at) / CANCELED: 여기에 ck_payment_canceled (canceled_at)까지
    private void forceStatus(Long paymentId, PaymentStatus status) {
        String paymentKey = "test_payment_key_" + paymentId; // uk_payment_payment_key라 주문마다 다르게
        if (status == PaymentStatus.DONE) {
            jdbcTemplate.update(
                    "UPDATE payment SET status = 'DONE', payment_key = ?, approved_at = now() WHERE id = ?",
                    paymentKey, paymentId);
            return;
        }
        if (status == PaymentStatus.CANCELED) {
            jdbcTemplate.update(
                    "UPDATE payment SET status = 'CANCELED', payment_key = ?, approved_at = now(), canceled_at = now() WHERE id = ?",
                    paymentKey, paymentId);
            return;
        }
        // IN_PROGRESS, ABORTED, EXPIRED는 상태 외에 필요한 컬럼이 없다
        jdbcTemplate.update("UPDATE payment SET status = ? WHERE id = ?", status.name(), paymentId);
    }

    // 주문 생성 시각을 바꾼다. created_at은 DB가 now()로 채우므로 오래된 주문을 만들 때 쓴다
    private void setCreatedAt(Long paymentId, OffsetDateTime createdAt) {
        jdbcTemplate.update("UPDATE payment SET created_at = ? WHERE id = ?", createdAt, paymentId);
    }

    @Test
    @DisplayName("IN_PROGRESS가 된 시각이 기준 시각보다 이전인 주문을 찾는다")
    void findInProgressUpdatedBeforeFindsOldInProgress() {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        paymentRepository.startIfReady(payment.getOrderId(), userId, 5_000L, PAYMENT_KEY); // 트리거가 updated_at을 채움
        OffsetDateTime updatedAt = updatedAtOf(payment.getId());

        // when
        List<Payment> found = paymentRepository.findInProgressUpdatedBefore(updatedAt.plusSeconds(1), IN_PROGRESS_LIMIT);

        // then
        assertThat(found).extracting(Payment::getOrderId).containsExactly(payment.getOrderId());
    }

    @Test
    @DisplayName("IN_PROGRESS가 된 시각이 기준 시각과 같은 주문은 찾지 않는다")
    void findInProgressUpdatedBeforeExcludesBoundary() {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        paymentRepository.startIfReady(payment.getOrderId(), userId, 5_000L, PAYMENT_KEY); // 트리거가 updated_at을 채움
        OffsetDateTime updatedAt = updatedAtOf(payment.getId());

        // when
        List<Payment> found = paymentRepository.findInProgressUpdatedBefore(updatedAt, IN_PROGRESS_LIMIT);

        // then
        assertThat(found).isEmpty();
    }

    @ParameterizedTest(name = "{0}")
    @EnumSource(value = PaymentStatus.class, names = "IN_PROGRESS", mode = EnumSource.Mode.EXCLUDE)
    @DisplayName("IN_PROGRESS가 아닌 주문은 시각이 기준보다 이전이어도 찾지 않는다")
    void findInProgressUpdatedBeforeIgnoresOtherStatus(PaymentStatus status) {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        forceStatus(payment.getId(), status);
        OffsetDateTime updatedAt = updatedAtOf(payment.getId());

        // when
        List<Payment> found = paymentRepository.findInProgressUpdatedBefore(updatedAt.plusSeconds(1), IN_PROGRESS_LIMIT);

        // then
        assertThat(found).isEmpty();
    }

    @Test
    @DisplayName("취소된 주문을 읽으면 DB의 취소 시각이 엔티티에 담긴다")
    void readsCanceledAtOfCanceledOrder() {
        // given
        Payment payment = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        forceStatus(payment.getId(), PaymentStatus.CANCELED); // canceled_at = now()도 같이 채움
        entityManager.clear(); // JDBC로 바꾼 값을 모르는 엔티티를 컨텍스트에 남기지 않음

        // when
        Payment found = paymentRepository.findById(payment.getId()).orElseThrow();

        // then
        assertThat(found.getCanceledAt()).isNotNull();
    }

    @Test
    @DisplayName("내 주문만 생성 시각 최신순으로 한 페이지 가져온다")
    void findMyPaymentsReturnsOwnOrdersNewestFirst() {
        // given: 내 주문 3개를 생성 시각이 다르게, 남의 주문 1개
        Payment oldest = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        Payment middle = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        Payment newest = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        Payment others = paymentRepository.saveAndFlush(Payment.ready(insertOtherUser(), ChargeAmount.KRW_5000));
        setCreatedAt(oldest.getId(), EXPIRE_BEFORE.minusMinutes(20));
        setCreatedAt(middle.getId(), EXPIRE_BEFORE.minusMinutes(10));
        setCreatedAt(newest.getId(), EXPIRE_BEFORE);
        setCreatedAt(others.getId(), EXPIRE_BEFORE.plusMinutes(10)); // 가장 최신이지만 남의 주문
        entityManager.clear(); // JDBC로 바꾼 생성 시각을 모르는 엔티티를 컨텍스트에 남기지 않음

        // when
        Page<Payment> page = paymentRepository.findByUserIdOrderByCreatedAtDescIdDesc(userId, PageRequest.of(0, 20));

        // then
        assertThat(page.getContent()).extracting(Payment::getOrderId)
                .containsExactly(newest.getOrderId(), middle.getOrderId(), oldest.getOrderId());
        assertThat(page.getTotalElements()).isEqualTo(3);
    }

    @Test
    @DisplayName("페이지 크기보다 주문이 많으면 크기만큼만 가져오고 전체 개수와 다음 페이지가 있음을 알려 준다")
    void findMyPaymentsSplitsIntoPages() {
        // given: 내 주문 3개
        for (int i = 0; i < 3; i++) {
            paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        }

        // when: 한 페이지에 2개씩, 첫 페이지
        Page<Payment> page = paymentRepository.findByUserIdOrderByCreatedAtDescIdDesc(userId, PageRequest.of(0, 2));

        // then
        assertThat(page.getContent()).hasSize(2);
        assertThat(page.getTotalElements()).isEqualTo(3);
        assertThat(page.hasNext()).isTrue();
    }

    @Test
    @DisplayName("생성 시각이 같으면 나중에 만든 주문(id가 큰 것)부터 가져온다")
    void findMyPaymentsOrdersByIdWhenCreatedAtIsSame() {
        // given: 한 트랜잭션에서 저장하면 created_at이 모두 같다 (now()는 트랜잭션 시작 시각)
        Payment first = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        Payment second = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));
        Payment third = paymentRepository.saveAndFlush(Payment.ready(userId, ChargeAmount.KRW_5000));

        // when
        Page<Payment> page = paymentRepository.findByUserIdOrderByCreatedAtDescIdDesc(userId, PageRequest.of(0, 20));

        // then
        assertThat(page.getContent()).extracting(Payment::getOrderId)
                .containsExactly(third.getOrderId(), second.getOrderId(), first.getOrderId());
    }

    // 트리거가 채운 updated_at을 읽는다. UPDATE로 바꾸면 트리거가 now()로 덮어써서, 시각을 바꾸지 않고 읽은 값으로 기준을 정한다
    private OffsetDateTime updatedAtOf(Long paymentId) {
        return jdbcTemplate.queryForObject("SELECT updated_at FROM payment WHERE id = ?", OffsetDateTime.class, paymentId);
    }


    // IN_PROGRESS 주문을 IN_PROGRESS가 된 시각(updated_at)을 정해서 넣는다. 주문번호를 돌려준다
    // 트리거는 UPDATE에만 걸려서, INSERT로 넣으면 지정한 updated_at이 그대로 남는다
    // 주문은 IN_PROGRESS가 되기 조금 전에 만들어지므로 created_at은 updated_at 5초 전으로 둔다
    private String insertInProgress(String orderId, OffsetDateTime updatedAt) {
        jdbcTemplate.update("""
                INSERT INTO payment (order_id, order_name, user_id, amount, status, payment_key, created_at, updated_at)
                VALUES (?, '크레딧 5,000', ?, 5000, 'IN_PROGRESS', ?, ?, ?)
                """, orderId, userId, "tgen_" + orderId, updatedAt.minusSeconds(5), updatedAt);
        return orderId;
    }

    @Test
    @DisplayName("기준 시각보다 이전에 IN_PROGRESS가 된 주문을 오래된 순으로 가져온다")
    void findInProgressUpdatedBeforeReturnsOldestFirst() {
        // given: 넣는 순서(id 순서)와 IN_PROGRESS가 된 시각 순서를 다르게 둔다. id순이 아니라 시각순인지 보기 위함
        String middle = insertInProgress("in-progress-middle", OffsetDateTime.parse("2026-12-02T14:01:00+09:00"));
        String newest = insertInProgress("in-progress-newest", OffsetDateTime.parse("2026-12-02T14:02:00+09:00"));
        String oldest = insertInProgress("in-progress-oldest", OffsetDateTime.parse("2026-12-02T14:00:00+09:00"));

        // when
        List<Payment> found = paymentRepository.findInProgressUpdatedBefore(
                OffsetDateTime.parse("2026-12-02T14:03:00+09:00"), IN_PROGRESS_LIMIT);

        // then
        assertThat(found).extracting(Payment::getOrderId).containsExactly(oldest, middle, newest);
    }


    @Test
    @DisplayName("대상 주문이 상한보다 많으면 오래된 순으로 상한만큼만 가져오고 최근 주문은 다음 회차로 남긴다")
    void findInProgressUpdatedBeforeCutsAtLimitKeepingOldest() {
        // given: 대상 3건, 상한 2. 2단계 테스트와 같이 넣는 순서와 시각 순서를 다르게 둔다
        String middle = insertInProgress("in-progress-middle", OffsetDateTime.parse("2026-12-02T14:01:00+09:00"));
        insertInProgress("in-progress-newest", OffsetDateTime.parse("2026-12-02T14:02:00+09:00"));
        String oldest = insertInProgress("in-progress-oldest", OffsetDateTime.parse("2026-12-02T14:00:00+09:00"));

        // when
        List<Payment> found = paymentRepository.findInProgressUpdatedBefore(
                OffsetDateTime.parse("2026-12-02T14:03:00+09:00"), 2);

        // then
        assertThat(found).extracting(Payment::getOrderId).containsExactly(oldest, middle);
    }
}
