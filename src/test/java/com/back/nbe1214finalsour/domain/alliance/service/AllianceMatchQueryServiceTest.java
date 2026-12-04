package com.back.nbe1214finalsour.domain.alliance.service;

import com.back.nbe1214finalsour.domain.alliance.dto.AllianceMatchResponse;
import com.back.nbe1214finalsour.domain.alliance.entity.AllianceMatchStatus;
import com.back.nbe1214finalsour.domain.alliance.entity.AllianceMatch;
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
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.then;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;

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
        assertThat(result).isEqualTo(database.withScores(120, 75, List.of()));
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
        assertThat(result).isEqualTo(database.withScores(0, 75, List.of()));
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

    @Test
    void trackedRedisContributionsUseSameSnapshotAsScores() {
        AllianceMatchResponse database = trackedResponse(AllianceMatchStatus.IN_PROGRESS);
        given(lists.match(MATCH_ID, SCHOOL_ID)).willReturn(database);
        given(redis.opsForHash()).willReturn(hashes);
        given(hashes.entries(KEY)).willReturn(Map.of("A", "12", "B", "15", "trackingVersion", "1",
                "aUniversity1Contribution", "4", "aUniversity2Contribution", "8",
                "bUniversity1Contribution", "5", "bUniversity2Contribution", "10"));
        AllianceMatchResponse result = service.match(MATCH_ID, SCHOOL_ID);
        assertThat(result.contributions()).extracting(AllianceMatchResponse.Contribution::score)
                .containsExactly(4L, 8L, 5L, 10L);
        assertThat(result.contributions().get(0).score() + result.contributions().get(1).score()).isEqualTo(result.aScore());
        assertThat(result.contributions().get(2).score() + result.contributions().get(3).score()).isEqualTo(result.bScore());
    }

    @Test
    void untrackedRedisNeverCombinesDatabaseContributionsWithRedisScores() {
        AllianceMatchResponse database = trackedResponse(AllianceMatchStatus.IN_PROGRESS);
        given(lists.match(MATCH_ID, SCHOOL_ID)).willReturn(database);
        given(redis.opsForHash()).willReturn(hashes);
        given(hashes.entries(KEY)).willReturn(Map.of("A", "12", "B", "15"));
        AllianceMatchResponse result = service.match(MATCH_ID, SCHOOL_ID);
        assertThat(result.aScore()).isEqualTo(12);
        assertThat(result.bScore()).isEqualTo(15);
        assertThat(result.contributions()).isEmpty();
    }

    @Test
    void missingRedisUsesDatabaseContributionSnapshot() {
        AllianceMatchResponse database = trackedResponse(AllianceMatchStatus.IN_PROGRESS);
        given(lists.match(MATCH_ID, SCHOOL_ID)).willReturn(database);
        given(redis.opsForHash()).willReturn(hashes);
        given(hashes.entries(KEY)).willReturn(Map.of());
        AllianceMatchResponse result = service.match(MATCH_ID, SCHOOL_ID);
        assertThat(result.contributions()).extracting(AllianceMatchResponse.Contribution::score)
                .containsExactly(4L, 6L, 8L, 12L);
        assertThat(result.contributions().get(0).score() + result.contributions().get(1).score()).isEqualTo(result.aScore());
        assertThat(result.contributions().get(2).score() + result.contributions().get(3).score()).isEqualTo(result.bScore());
    }

    @Test
    void requestedMatchHasNoContributions() {
        AllianceMatchResponse database = response(AllianceMatchStatus.REQUESTED);
        given(lists.match(MATCH_ID, SCHOOL_ID)).willReturn(database);
        assertThat(service.match(MATCH_ID, SCHOOL_ID).contributions()).isEmpty();
        then(redis).shouldHaveNoInteractions();
    }

    private AllianceMatchResponse trackedResponse(AllianceMatchStatus status) {
        AllianceMatch match = mock(AllianceMatch.class);
        given(match.getStatus()).willReturn(status);
        given(match.getAllianceAId()).willReturn(10L);
        given(match.getAllianceBId()).willReturn(20L);
        given(match.getAUniversity1Id()).willReturn(101L);
        given(match.getAUniversity2Id()).willReturn(102L);
        given(match.getBUniversity1Id()).willReturn(201L);
        given(match.getBUniversity2Id()).willReturn(202L);
        given(match.getAUniversity1Contribution()).willReturn(4L);
        given(match.getAUniversity2Contribution()).willReturn(6L);
        given(match.getBUniversity1Contribution()).willReturn(8L);
        given(match.getBUniversity2Contribution()).willReturn(12L);
        given(match.getAScore()).willReturn(10L);
        given(match.getBScore()).willReturn(20L);
        return new AllianceMatchResponse(match, Map.of(101L, "학교1", 102L, "학교2", 201L, "학교3", 202L, "학교4"));
    }

    private AllianceMatchResponse response(AllianceMatchStatus status) {
        return new AllianceMatchResponse(MATCH_ID, 10L, 20L, null, status, 3,
                NOW, NOW.plusHours(1), NOW.plusHours(2), NOW.plusHours(5), 10L, 20L);
    }
}
