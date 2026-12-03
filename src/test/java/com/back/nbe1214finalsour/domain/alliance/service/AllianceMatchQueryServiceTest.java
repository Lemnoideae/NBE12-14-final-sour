package com.back.nbe1214finalsour.domain.alliance.service;

import com.back.nbe1214finalsour.domain.alliance.dto.AllianceMatchResponse;
import com.back.nbe1214finalsour.domain.alliance.entity.AllianceMatchStatus;
import com.back.nbe1214finalsour.global.exception.BusinessException;
import com.back.nbe1214finalsour.global.exception.ErrorCode;
import com.back.nbe1214finalsour.global.redis.RedisKey;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.HashOperations;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.lang.reflect.Modifier;
import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.then;
import static org.mockito.Mockito.inOrder;

@ExtendWith(MockitoExtension.class)
class AllianceMatchQueryServiceTest {
    private static final long MATCH_ID = 99L;
    private static final long SCHOOL_ID = 101L;
    private static final String KEY = RedisKey.MATCH_SCORE.of(MATCH_ID);
    private static final OffsetDateTime NOW = OffsetDateTime.parse("2026-11-24T09:00:00+09:00");
    private static final String TRANSACTION_REASON =
            "Redis 조회가 DB 트랜잭션에 묶이지 않도록 이 클래스에는 @Transactional을 두지 않는다(.gemini/styleguide.md:31)";

    @Mock private AllianceListService lists;
    @Mock private StringRedisTemplate redis;
    @Mock private HashOperations<String, Object, Object> hashes;
    private AllianceMatchQueryService service;

    @BeforeEach
    void setUp() {
        service = new AllianceMatchQueryService(lists, redis);
    }

    @Test
    void inProgress_usesRedisAfterDatabaseRead() {
        // given
        AllianceMatchResponse database = response(AllianceMatchStatus.IN_PROGRESS);
        given(lists.match(MATCH_ID, SCHOOL_ID)).willReturn(database);
        given(redis.opsForHash()).willReturn(hashes);
        given(hashes.entries(KEY)).willReturn(Map.of("A", "120", "B", "75"));

        // when
        AllianceMatchResponse result = service.match(MATCH_ID, SCHOOL_ID);

        // then
        assertThat(result).isEqualTo(database.withScores(120, 75));
        assertThat(database.aScore()).isEqualTo(10L);
        assertThat(database.bScore()).isEqualTo(20L);
        InOrder order = inOrder(lists, hashes);
        then(lists).should(order).match(MATCH_ID, SCHOOL_ID);
        then(hashes).should(order).entries(KEY);
    }

    @Test
    void inProgress_missingHashUsesDatabase() {
        // given
        AllianceMatchResponse database = response(AllianceMatchStatus.IN_PROGRESS);
        given(lists.match(MATCH_ID, SCHOOL_ID)).willReturn(database);
        given(redis.opsForHash()).willReturn(hashes);
        given(hashes.entries(KEY)).willReturn(Map.of());

        // when
        AllianceMatchResponse result = service.match(MATCH_ID, SCHOOL_ID);

        // then
        assertThat(result).isSameAs(database);
    }

    @Test
    void inProgress_missingFieldUsesZero() {
        // given
        AllianceMatchResponse database = response(AllianceMatchStatus.IN_PROGRESS);
        given(lists.match(MATCH_ID, SCHOOL_ID)).willReturn(database);
        given(redis.opsForHash()).willReturn(hashes);
        given(hashes.entries(KEY)).willReturn(Map.of("B", "75"));

        // when
        AllianceMatchResponse result = service.match(MATCH_ID, SCHOOL_ID);

        // then
        assertThat(result).isEqualTo(database.withScores(0, 75));
    }

    @Test
    void finished_usesDatabaseWithoutRedis() {
        // given
        AllianceMatchResponse database = response(AllianceMatchStatus.FINISHED);
        given(lists.match(MATCH_ID, SCHOOL_ID)).willReturn(database);

        // when
        AllianceMatchResponse result = service.match(MATCH_ID, SCHOOL_ID);

        // then
        assertThat(result).isSameAs(database);
        then(redis).shouldHaveNoInteractions();
    }

    @Test
    void databaseFailure_propagatesWithoutRedis() {
        // given
        BusinessException failure = new BusinessException(ErrorCode.ALLY_NOT_MEMBER);
        given(lists.match(MATCH_ID, SCHOOL_ID)).willThrow(failure);

        // when
        Throwable thrown = catchThrowable(() -> service.match(MATCH_ID, SCHOOL_ID));

        // then
        assertThat(thrown).isSameAs(failure);
        then(redis).shouldHaveNoInteractions();
    }

    @Test
    void queryServiceAndPublicMethodsMustNotBeTransactional() {
        // given
        Class<AllianceMatchQueryService> type = AllianceMatchQueryService.class;

        // when
        boolean classTransactional = type.isAnnotationPresent(Transactional.class);
        boolean methodTransactional = Arrays.stream(type.getDeclaredMethods())
                .filter(method -> Modifier.isPublic(method.getModifiers()))
                .anyMatch(method -> method.isAnnotationPresent(Transactional.class));

        // then
        assertThat(classTransactional).as(TRANSACTION_REASON).isFalse();
        assertThat(methodTransactional).as(TRANSACTION_REASON).isFalse();
    }

    private AllianceMatchResponse response(AllianceMatchStatus status) {
        return new AllianceMatchResponse(MATCH_ID, 10L, 20L, null, status, 3,
                NOW, NOW.plusHours(1), NOW.plusHours(2), NOW.plusHours(5), 10L, 20L);
    }
}
