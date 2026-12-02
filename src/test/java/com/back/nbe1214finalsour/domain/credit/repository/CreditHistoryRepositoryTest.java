package com.back.nbe1214finalsour.domain.credit.repository;

import com.back.nbe1214finalsour.IntegrationTest;
import com.back.nbe1214finalsour.domain.credit.entity.CreditHistory;
import com.back.nbe1214finalsour.domain.credit.entity.CreditHistoryType;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@IntegrationTest
@Transactional
class CreditHistoryRepositoryTest {

    private static final UUID KEY = UUID.fromString("123e4567-e89b-12d3-a456-426614174000");

    @Autowired
    private CreditHistoryRepository creditHistoryRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private EntityManager entityManager;

    private Long userId;
    private Long otherUserId;
    private Long userItemId;
    private Long logoItemId;

    @BeforeEach
    void setUp() {
        Long universityId = jdbcTemplate.queryForObject(
                "INSERT INTO university (name) VALUES ('원장테스트대') RETURNING id", Long.class);
        Long departmentId = jdbcTemplate.queryForObject(
                "INSERT INTO department (university_id, name) VALUES (?, '컴퓨터공학과') RETURNING id",
                Long.class, universityId);
        userId = insertUser(universityId, departmentId, "원장유저", "ledger@test.com", "f");
        otherUserId = insertUser(universityId, departmentId, "원장다른유저", "ledger-other@test.com", "0");

        // 로고 아이템은 종류별로 하나만 허용(uk_item_logo_type)하므로, 이미 있으면 그걸 쓴다
        jdbcTemplate.update("""
                INSERT INTO item (name, content, type, pay_type, price, duration, multiplier)
                VALUES ('원장 테스트 학교 로고', '우리 학교 로고 변경', 'LOGO_UNIVERSITY', 'CREDIT', 3900, NULL, NULL)
                ON CONFLICT DO NOTHING
                """);
        logoItemId = jdbcTemplate.queryForObject(
                "SELECT id FROM item WHERE type = 'LOGO_UNIVERSITY'", Long.class);

        userItemId = insertLogoUserItem(userId);
    }

    // 이 회원의 로고 구매 이력 (영구라 expired_at 없음)
    private Long insertLogoUserItem(Long ownerId) {
        return jdbcTemplate.queryForObject("""
                INSERT INTO user_item (user_id, item_id, price, logo_image_url)
                VALUES (?, ?, 3900, 'https://cdn.devcproject.cloud/custom-logo/1/abc.png')
                RETURNING id
                """, Long.class, ownerId, logoItemId);
    }

    private Long insertUser(Long universityId, Long departmentId, String nickname, String email, String hashChar) {
        return jdbcTemplate.queryForObject("""
                INSERT INTO users (university_id, department_id, nickname, email, email_hash, password, approved_at)
                VALUES (?, ?, ?, ?, ?, 'password', now())
                RETURNING id
                """, Long.class, universityId, departmentId, nickname, email, hashChar.repeat(64));
    }

    // 이 회원의 결제 한 건. status는 기본값 READY이고, 원장 FK는 (payment_id, user_id)만 본다
    private Long insertPayment(Long ownerId) {
        return jdbcTemplate.queryForObject("""
                INSERT INTO payment (order_id, order_name, user_id, amount)
                VALUES ('charge-test-order-0001', '크레딧 5,000', ?, 5000)
                RETURNING id
                """, Long.class, ownerId);
    }

    @Test
    @DisplayName("크레딧 사용 내역(USE)을 저장하면 입력한 값 그대로 DB에서 다시 읽힌다")
    void saveUseHistory() {
        // when
        CreditHistory saved = creditHistoryRepository.saveAndFlush(
                CreditHistory.use(userId, userItemId, 3900L, 1100L, null));
        entityManager.clear();   // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        CreditHistory found = creditHistoryRepository.findById(saved.getId()).orElseThrow();
        assertThat(found.getUserId()).isEqualTo(userId);
        assertThat(found.getUserItemId()).isEqualTo(userItemId);
        assertThat(found.getPaymentId()).isNull();
        assertThat(found.getType()).isEqualTo(CreditHistoryType.USE);
        assertThat(found.getAmount()).isEqualTo(3900L);
        assertThat(found.getBalanceAfter()).isEqualTo(1100L);
        assertThat(found.getCreatedAt()).isNotNull();
    }

    @Test
    @DisplayName("다른 회원의 구매 이력에는 원장을 연결할 수 없다 (복합 FK)")
    void cannotLinkOtherUsersUserItem() {
        assertThatThrownBy(() -> creditHistoryRepository.saveAndFlush(
                CreditHistory.use(otherUserId, userItemId, 3900L, 1100L, null)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("같은 회원이 같은 멱등 키로 사용 내역을 두 번 저장하면 DB가 거부한다")
    void rejectsSameIdempotencyKeyForSameUser() {
        // given
        Long secondUserItemId = insertLogoUserItem(userId);
        creditHistoryRepository.saveAndFlush(CreditHistory.use(userId, userItemId, 3900L, 1100L, KEY));

        // when & then
        assertThatThrownBy(() -> creditHistoryRepository.saveAndFlush(
                CreditHistory.use(userId, secondUserItemId, 3900L, 1100L, KEY)))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasStackTraceContaining("uk_credit_history_user_idempotency_key");
    }

    @Test
    @DisplayName("다른 회원이 같은 멱등 키를 쓰면 둘 다 저장된다")
    void allowsSameIdempotencyKeyForDifferentUsers() {
        // given
        Long otherUserItemId = insertLogoUserItem(otherUserId);

        // when
        creditHistoryRepository.saveAndFlush(CreditHistory.use(userId, userItemId, 3900L, 1100L, KEY));
        creditHistoryRepository.saveAndFlush(CreditHistory.use(otherUserId, otherUserItemId, 3900L, 1100L, KEY));

        // then
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM credit_history WHERE idempotency_key = ?", Long.class, KEY))
                .isEqualTo(2L);
    }

    @Test
    @DisplayName("멱등 키가 없는 사용 내역은 같은 회원이라도 여러 건 저장된다")
    void allowsMultipleNullIdempotencyKeys() {
        // given
        Long secondUserItemId = insertLogoUserItem(userId);

        // when
        creditHistoryRepository.saveAndFlush(CreditHistory.use(userId, userItemId, 3900L, 1100L, null));
        creditHistoryRepository.saveAndFlush(CreditHistory.use(userId, secondUserItemId, 3900L, 1100L, null));

        // then
        assertThat(jdbcTemplate.queryForObject(
                "SELECT count(*) FROM credit_history WHERE user_id = ? AND idempotency_key IS NULL",
                Long.class, userId))
                .isEqualTo(2L);
    }

    @Test
    @DisplayName("충전 내역(CHARGE)을 저장하면 결제에 연결되고 입력한 값 그대로 DB에서 다시 읽힌다")
    void saveChargeHistory() {
        // given
        Long paymentId = insertPayment(userId);

        // when
        CreditHistory saved = creditHistoryRepository.saveAndFlush(
                CreditHistory.charge(userId, paymentId, 5_000L, 12_000L));
        entityManager.clear();   // 영속성 컨텍스트를 비워 DB에서 다시 읽음

        // then
        CreditHistory found = creditHistoryRepository.findById(saved.getId()).orElseThrow();
        assertThat(found.getType()).isEqualTo(CreditHistoryType.CHARGE);
        assertThat(found.getUserId()).isEqualTo(userId);
        assertThat(found.getPaymentId()).isEqualTo(paymentId);
        assertThat(found.getUserItemId()).isNull();
        assertThat(found.getAmount()).isEqualTo(5_000L);
        assertThat(found.getBalanceAfter()).isEqualTo(12_000L);
        assertThat(found.getIdempotencyKey()).isNull();
        assertThat(found.getCreatedAt()).isNotNull();
    }

    @Test
    @DisplayName("같은 결제로 충전 내역을 두 번 저장하면 DB가 거부한다")
    void rejectsSecondChargeForSamePayment() {
        // given
        Long paymentId = insertPayment(userId);
        creditHistoryRepository.saveAndFlush(CreditHistory.charge(userId, paymentId, 5_000L, 12_000L));

        // when & then
        assertThatThrownBy(() -> creditHistoryRepository.saveAndFlush(
                CreditHistory.charge(userId, paymentId, 5_000L, 17_000L)))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasStackTraceContaining("uk_credit_history_payment");
    }

    // 내역의 생성 시각을 바꾼다. created_at은 DB가 now()로 채우므로 순서를 시험할 때 쓴다 (credit_history에는 시각을 덮어쓰는 트리거가 없다)
    private void setCreatedAt(Long creditHistoryId, OffsetDateTime createdAt) {
        jdbcTemplate.update("UPDATE credit_history SET created_at = ? WHERE id = ?", createdAt, creditHistoryId);
    }

    @Test
    @DisplayName("내 크레딧 내역을 생성 시각 최신순으로 가져오고, 사용은 아이템 이름을 충전은 주문번호를 붙인다")
    void findPageByUserIdReturnsOwnHistoryWithItemAndOrder() {
        // given: 사용 내역을 먼저 저장(id가 작음)하고 생성 시각은 더 늦게 둔다. id순이 아니라 시각순인지 보기 위함
        CreditHistory use = creditHistoryRepository.saveAndFlush(CreditHistory.use(userId, userItemId, 3900L, 1100L, null));
        CreditHistory charge = creditHistoryRepository.saveAndFlush(
                CreditHistory.charge(userId, insertPayment(userId), 5000L, 5000L));
        creditHistoryRepository.saveAndFlush(CreditHistory.use(otherUserId, insertLogoUserItem(otherUserId), 3900L, 0L, null)); // 남의 내역
        setCreatedAt(use.getId(), OffsetDateTime.parse("2026-11-24T14:05:03+09:00"));
        setCreatedAt(charge.getId(), OffsetDateTime.parse("2026-11-24T14:04:58+09:00"));
        entityManager.clear();
        String itemName = jdbcTemplate.queryForObject("SELECT name FROM item WHERE id = ?", String.class, logoItemId);

        // when
        Page<CreditHistoryRow> page = creditHistoryRepository.findPageByUserId(userId, PageRequest.of(0, 20));

        // then
        assertThat(page.getTotalElements()).isEqualTo(2);
        assertThat(page.getContent()).extracting(CreditHistoryRow::creditHistoryId)
                .containsExactly(use.getId(), charge.getId());

        CreditHistoryRow useRow = page.getContent().get(0);
        assertThat(useRow.type()).isEqualTo(CreditHistoryType.USE);
        assertThat(useRow.amount()).isEqualTo(3900L);
        assertThat(useRow.balanceAfter()).isEqualTo(1100L);
        assertThat(useRow.itemId()).isEqualTo(logoItemId);
        assertThat(useRow.itemName()).isEqualTo(itemName);
        assertThat(useRow.orderId()).isNull();

        CreditHistoryRow chargeRow = page.getContent().get(1);
        assertThat(chargeRow.type()).isEqualTo(CreditHistoryType.CHARGE);
        assertThat(chargeRow.itemId()).isNull();
        assertThat(chargeRow.itemName()).isNull();
        assertThat(chargeRow.orderId()).isEqualTo("charge-test-order-0001");
    }

    @Test
    @DisplayName("크레딧 내역을 페이지 크기만큼 잘라 가져오고, 전체 개수와 다음 페이지 여부를 알려 준다")
    void findPageByUserIdSplitsPages() {
        // given: 같은 회원의 사용 내역 3건. 잔액은 7,800 → 3,900 → 0 순으로 줄어든다
        CreditHistory oldest = creditHistoryRepository.saveAndFlush(
                CreditHistory.use(userId, userItemId, 3900L, 7800L, null));
        CreditHistory middle = creditHistoryRepository.saveAndFlush(
                CreditHistory.use(userId, insertLogoUserItem(userId), 3900L, 3900L, null));
        CreditHistory newest = creditHistoryRepository.saveAndFlush(
                CreditHistory.use(userId, insertLogoUserItem(userId), 3900L, 0L, null));
        setCreatedAt(oldest.getId(), OffsetDateTime.parse("2026-11-24T14:00:00+09:00"));
        setCreatedAt(middle.getId(), OffsetDateTime.parse("2026-11-24T14:01:00+09:00"));
        setCreatedAt(newest.getId(), OffsetDateTime.parse("2026-11-24T14:02:00+09:00"));
        entityManager.clear();

        // when
        Page<CreditHistoryRow> first = creditHistoryRepository.findPageByUserId(userId, PageRequest.of(0, 2));
        Page<CreditHistoryRow> second = creditHistoryRepository.findPageByUserId(userId, PageRequest.of(1, 2));

        // then
        assertThat(first.getContent()).extracting(CreditHistoryRow::creditHistoryId)
                .containsExactly(newest.getId(), middle.getId());
        assertThat(first.getTotalElements()).isEqualTo(3);
        assertThat(first.hasNext()).isTrue();

        assertThat(second.getContent()).extracting(CreditHistoryRow::creditHistoryId)
                .containsExactly(oldest.getId());
        assertThat(second.hasNext()).isFalse();
    }

    @Test
    @DisplayName("생성 시각이 같으면 나중에 만든 내역(id가 큰 것)부터 가져온다")
    void findPageByUserIdOrdersByIdWhenCreatedAtIsSame() {
        // given: 한 트랜잭션에서 저장하면 created_at이 모두 같다 (now()는 트랜잭션 시작 시각). 잔액은 7,800 → 3,900 → 0
        CreditHistory first = creditHistoryRepository.saveAndFlush(
                CreditHistory.use(userId, userItemId, 3900L, 7800L, null));
        CreditHistory second = creditHistoryRepository.saveAndFlush(
                CreditHistory.use(userId, insertLogoUserItem(userId), 3900L, 3900L, null));
        CreditHistory third = creditHistoryRepository.saveAndFlush(
                CreditHistory.use(userId, insertLogoUserItem(userId), 3900L, 0L, null));
        entityManager.clear();

        // when
        Page<CreditHistoryRow> page = creditHistoryRepository.findPageByUserId(userId, PageRequest.of(0, 20));

        // then
        assertThat(page.getContent()).extracting(CreditHistoryRow::creditHistoryId)
                .containsExactly(third.getId(), second.getId(), first.getId());
    }
}