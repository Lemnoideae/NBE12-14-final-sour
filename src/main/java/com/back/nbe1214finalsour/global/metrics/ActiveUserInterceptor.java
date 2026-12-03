package com.back.nbe1214finalsour.global.metrics;

import com.back.nbe1214finalsour.global.security.AuthUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;

/** 로그인한 사용자의 API 요청을 {@link ActiveUserTracker}에 남긴다. {@link ActiveUserWebConfig}가 등록한다 */
@RequiredArgsConstructor
public class ActiveUserInterceptor implements HandlerInterceptor {

    private final ActiveUserTracker activeUserTracker;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof AuthUser user) {
            activeUserTracker.record(user.userId());
        }
        return true;
    }
}
