package com.back.nbe1214finalsour.domain.click.service;

import com.back.nbe1214finalsour.global.exception.BusinessException;
import com.back.nbe1214finalsour.global.exception.ErrorCode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

/**
 * 한도 근처 유지 검증. 1초(요청 1번)에 12클릭 이상인 요청만 세고, 180초 안에 150번을 넘으면 막는다.
 * Lua({@code incr-with-ttl.lua})가 INCR한 뒤의 값을 받는다.
 */
@ExtendWith(MockitoExtension.class)
class SustainedClickLimiterTest {

    private static final Long USER_ID = 1L;

    @Mock
    private StringRedisTemplate stringRedisTemplate;

    @InjectMocks
    private SustainedClickLimiter sustainedClickLimiter;

    @ParameterizedTest
    @ValueSource(ints = {1, 11})
    @DisplayName("12클릭 미만 요청은 세지 않는다 (Redis를 부르지 않는다)")
    void check_skipsBelowHighRate(int clickCount) {
        assertThatCode(() -> sustainedClickLimiter.check(USER_ID, clickCount)).doesNotThrowAnyException();

        verifyNoInteractions(stringRedisTemplate);
    }

    @ParameterizedTest
    @ValueSource(longs = {1L, 149L, 150L})
    @DisplayName("12클릭 이상 요청이 150번까지는 통과한다")
    void check_allowsUpToLimit(long count) {
        given(stringRedisTemplate.<Long>execute(any(), anyList(), any())).willReturn(count);

        assertThatCode(() -> sustainedClickLimiter.check(USER_ID, 12)).doesNotThrowAnyException();
    }

    @ParameterizedTest
    @ValueSource(longs = {151L, 500L})
    @DisplayName("150번을 넘으면 CLICK_SUSTAINED_HIGH_RATE 예외")
    void check_rejectsOverLimit(long count) {
        given(stringRedisTemplate.<Long>execute(any(), anyList(), any())).willReturn(count);

        assertThatThrownBy(() -> sustainedClickLimiter.check(USER_ID, 20))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.CLICK_SUSTAINED_HIGH_RATE);
    }

    @Test
    @DisplayName("스크립트 결과가 null이면 막지 않는다 (한도 판단을 포기하고 통과시킨다)")
    void check_allowsWhenScriptReturnsNull() {
        given(stringRedisTemplate.<Long>execute(any(), anyList(), any())).willReturn(null);

        assertThatCode(() -> sustainedClickLimiter.check(USER_ID, 12)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("ratelimit:sustained:{userId} 키 하나와 TTL 180초를 스크립트에 넘긴다")
    void check_passesSustainedKeyAndWindowSeconds() {
        given(stringRedisTemplate.<Long>execute(any(), anyList(), any())).willReturn(1L);

        sustainedClickLimiter.check(USER_ID, 12);

        ArgumentCaptor<List<String>> keysCaptor = ArgumentCaptor.captor();
        ArgumentCaptor<Object> argsCaptor = ArgumentCaptor.captor();
        verify(stringRedisTemplate).execute(any(), keysCaptor.capture(), argsCaptor.capture());

        assertThat(keysCaptor.getValue()).containsExactly("ratelimit:sustained:1");
        // Lua의 ARGV[1]은 EXPIRE 초다. 문자열로 넘어간다
        assertThat(argsCaptor.getAllValues()).containsExactly("180");
    }
}
