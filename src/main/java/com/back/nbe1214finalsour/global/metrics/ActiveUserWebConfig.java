package com.back.nbe1214finalsour.global.metrics;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * 활동 사용자 기록 인터셉터를 /api/** 에 건다.
 * {@code @WebMvcTest}처럼 {@link ActiveUserTracker}가 없는 슬라이스 테스트에서는 등록하지 않는다.
 */
@Configuration(proxyBeanMethods = false)
@RequiredArgsConstructor
public class ActiveUserWebConfig implements WebMvcConfigurer {

    private final ObjectProvider<ActiveUserTracker> activeUserTracker;

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        activeUserTracker.ifAvailable(tracker ->
                registry.addInterceptor(new ActiveUserInterceptor(tracker)).addPathPatterns("/api/**"));
    }
}
