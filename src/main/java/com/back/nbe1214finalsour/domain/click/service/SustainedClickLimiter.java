package com.back.nbe1214finalsour.domain.click.service;

import com.back.nbe1214finalsour.global.exception.BusinessException;
import com.back.nbe1214finalsour.global.exception.ErrorCode;
import com.back.nbe1214finalsour.global.redis.RedisKey;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
@RequiredArgsConstructor
public class SustainedClickLimiter {

    private final StringRedisTemplate stringRedisTemplate;

    private static final RedisScript<Long> INCR_WITH_TTL = RedisScript.of(
            new ClassPathResource("redis/incr-with-ttl.lua"), Long.class);

    private static final int HIGH_RATE_CLICKS = 12;
    private static final int MAX_HIGH_RATE_SECONDS = 150;
    private static final int WINDOW_SECONDS = 180;

    public void check(Long userId, int clickCount) {
        if (clickCount < HIGH_RATE_CLICKS) {
            return;
        }
        Long count = stringRedisTemplate.execute(
                INCR_WITH_TTL,
                List.of(RedisKey.RATELIMIT_SUSTAINED.of(userId)),
                String.valueOf(WINDOW_SECONDS));

        if (count != null && count > MAX_HIGH_RATE_SECONDS) {
            throw new BusinessException(ErrorCode.CLICK_SUSTAINED_HIGH_RATE);
        }
    }
}
