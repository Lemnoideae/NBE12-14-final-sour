package com.back.nbe1214finalsour.domain.campus;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.back.nbe1214finalsour.domain.campus.service.CampusSnapshotService;
import com.back.nbe1214finalsour.domain.click.dto.UniversityActivityResponse;
import com.back.nbe1214finalsour.domain.click.service.ClickActivityService;
import com.back.nbe1214finalsour.domain.item.service.ActiveEffectService;
import com.back.nbe1214finalsour.domain.university.service.UniversityQueryService;
import com.back.nbe1214finalsour.global.security.AuthUser;
import com.back.nbe1214finalsour.global.security.Role;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.annotation.Transactional;
import org.slf4j.LoggerFactory;
import java.util.Optional;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.BDDMockito.*;

@ExtendWith(MockitoExtension.class)
class CampusSnapshotServiceTest {
    @Mock ClickActivityService activity;
    @Mock UniversityQueryService detail;
    @Mock ActiveEffectService effect;
    private final AuthUser user = new AuthUser(1L, 7L, 34L, Role.USER);

    private CampusSnapshotService service() { return new CampusSnapshotService(activity, detail, effect); }

    @Test
    void onlyRequestedServicesAreCalled() {
        // given
        var expected = new UniversityActivityResponse(1L, 2L, 3L, 4L);
        given(activity.getActivity(7L)).willReturn(expected);
        // when
        var result = service().getSnapshot(user, "activity,ACTIVITY");
        // then
        assertThat(result.activity()).isEqualTo(expected);
        assertThat(result.detail()).isNull();
        assertThat(result.effect()).isNull();
        assertThat(result.failed()).isEmpty();
        then(activity).should().getActivity(7L);
        then(detail).shouldHaveNoInteractions();
        then(effect).shouldHaveNoInteractions();
    }

    @Test
    void partialFailureKeepsSuccessfulNullEffect() {
        // given
        given(activity.getActivity(7L)).willThrow(new IllegalStateException("failure"));
        given(effect.findActive(1L)).willReturn(Optional.empty());
        // when
        var result = service().getSnapshot(user, "activity,effect");
        // then
        assertThat(result.activity()).isNull();
        assertThat(result.effect()).isNull();
        assertThat(result.failed()).containsExactly("activity");
        then(detail).shouldHaveNoInteractions();
        then(effect).should().findActive(1L);
    }

    @Test
    void partialFailureWarnHasNoThrowableAndDebugKeepsStack() {
        // given: 출력 설정과 무관하게 로그 이벤트의 예외 첨부 여부를 확인한다.
        Logger logger = (Logger) LoggerFactory.getLogger(CampusSnapshotService.class);
        Level previous = logger.getLevel();
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        logger.setLevel(Level.DEBUG);
        try {
            given(activity.getActivity(7L)).willThrow(new IllegalStateException("조회 오류"));
            given(effect.findActive(1L)).willReturn(Optional.empty());
            // when
            service().getSnapshot(user, "activity,effect");
            // then
            var warn = appender.list.stream().filter(event -> event.getLevel() == Level.WARN).toList();
            assertThat(warn).hasSize(1);
            assertThat(warn.getFirst().getFormattedMessage())
                    .contains("activity", "userId=1", "universityId=7", "IllegalStateException", "조회 오류");
            assertThat(warn.getFirst().getThrowableProxy()).isNull();
            assertThat(appender.list.stream().filter(event -> event.getLevel() == Level.DEBUG).toList())
                    .singleElement().satisfies(event -> assertThat(event.getThrowableProxy()).isNotNull());
        } finally {
            logger.detachAppender(appender);
            logger.setLevel(previous);
            appender.stop();
        }
    }

    @Test
    void allFailuresRethrowFirstException() {
        // given
        var first = new IllegalStateException("first");
        given(activity.getActivity(7L)).willThrow(first);
        given(detail.getUniversityDetail(7L, 7L)).willThrow(new IllegalArgumentException("second"));
        // when, then
        assertThatThrownBy(() -> service().getSnapshot(user, "detail,activity")).isSameAs(first);
        then(effect).shouldHaveNoInteractions();
    }

    @Test
    void noTransactionOnServiceOrMethods() {
        // given, when, then
        assertThat(CampusSnapshotService.class.isAnnotationPresent(Transactional.class)).isFalse();
        assertThat(CampusSnapshotService.class.getDeclaredMethods())
                .allMatch(method -> !method.isAnnotationPresent(Transactional.class));
    }
}
