package com.back.nbe1214finalsour.domain.alliance.service;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.binder.MeterBinder;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.concurrent.atomic.AtomicLong;

/**
 * 연합·대결 정리가 멈췄는지 보는 지표. 1분마다 DB에서 세어 둔 값을 내보낸다.
 * 처리 스케줄러가 1분 간격이라, 예정 시각보다 5분 넘게 지난 것만 "밀림"으로 센다.
 * <ul>
 *   <li>{@code alliance_overdue}: 만료 시각이 지났는데 EXPIRED가 아닌 연합</li>
 *   <li>{@code alliance_match_overdue{state}}: 끝날 시각이 지난 IN_PROGRESS, 시작 시각이 지난 SCHEDULED 대결</li>
 *   <li>{@code alliance_match_settlement_incomplete}: COMPLETED가 아닌 정산</li>
 *   <li>{@code alliance_settlement_auto_enabled}: 자동 정산 스케줄러 설정 (1 켜짐, 0 꺼짐)</li>
 * </ul>
 */
@Slf4j
@Component
public class AllianceHealthMetrics implements MeterBinder {

    static final String OVERDUE_ALLIANCES = """
            SELECT count(*) FROM alliance
            WHERE status <> 'EXPIRED' AND deleted_at IS NULL
              AND expired_at <= now() - interval '5 minutes'
            """;
    static final String OVERDUE_IN_PROGRESS_MATCHES = """
            SELECT count(*) FROM alliance_match
            WHERE status = 'IN_PROGRESS' AND deleted_at IS NULL
              AND ended_at <= now() - interval '5 minutes'
            """;
    static final String OVERDUE_SCHEDULED_MATCHES = """
            SELECT count(*) FROM alliance_match
            WHERE status = 'SCHEDULED' AND deleted_at IS NULL
              AND scheduled_start_at <= now() - interval '5 minutes'
            """;
    static final String INCOMPLETE_SETTLEMENTS = """
            SELECT count(*) FROM alliance_match_settlement
            WHERE status <> 'COMPLETED'
            """;

    private final JdbcTemplate jdbcTemplate;
    private final boolean autoSettlementEnabled;

    private final AtomicLong overdueAlliances = new AtomicLong();
    private final AtomicLong overdueInProgressMatches = new AtomicLong();
    private final AtomicLong overdueScheduledMatches = new AtomicLong();
    private final AtomicLong incompleteSettlements = new AtomicLong();

    public AllianceHealthMetrics(JdbcTemplate jdbcTemplate,
                                 @Value("${alliance.settlement.auto.enabled:false}") boolean autoSettlementEnabled) {
        this.jdbcTemplate = jdbcTemplate;
        this.autoSettlementEnabled = autoSettlementEnabled;
    }

    @Override
    public void bindTo(MeterRegistry registry) {
        Gauge.builder("alliance.overdue", overdueAlliances, AtomicLong::get)
                .description("만료 시각이 5분 넘게 지났는데 EXPIRED가 아닌 연합 수")
                .register(registry);
        Gauge.builder("alliance.match.overdue", overdueInProgressMatches, AtomicLong::get)
                .description("예정 시각이 5분 넘게 지났는데 상태가 바뀌지 않은 대결 수")
                .tag("state", "in_progress")
                .register(registry);
        Gauge.builder("alliance.match.overdue", overdueScheduledMatches, AtomicLong::get)
                .description("예정 시각이 5분 넘게 지났는데 상태가 바뀌지 않은 대결 수")
                .tag("state", "scheduled")
                .register(registry);
        Gauge.builder("alliance.match.settlement.incomplete", incompleteSettlements, AtomicLong::get)
                .description("COMPLETED가 아닌 대결 정산 수")
                .register(registry);
        Gauge.builder("alliance.settlement.auto.enabled", () -> autoSettlementEnabled ? 1 : 0)
                .description("자동 정산 스케줄러 설정 (alliance.settlement.auto.enabled)")
                .register(registry);
    }

    @Scheduled(initialDelayString = "PT10S", fixedDelayString = "PT1M")
    public void refresh() {
        try {
            overdueAlliances.set(count(OVERDUE_ALLIANCES));
            overdueInProgressMatches.set(count(OVERDUE_IN_PROGRESS_MATCHES));
            overdueScheduledMatches.set(count(OVERDUE_SCHEDULED_MATCHES));
            incompleteSettlements.set(count(INCOMPLETE_SETTLEMENTS));
        } catch (Exception e) {
            // 지표 갱신 실패는 서비스에 영향을 주지 않는다. 이전 값을 유지한다
            log.warn("[AllianceHealthMetrics] 연합·대결 지표 갱신 실패", e);
        }
    }

    private long count(String sql) {
        Long count = jdbcTemplate.queryForObject(sql, Long.class);
        return count == null ? 0 : count;
    }
}
