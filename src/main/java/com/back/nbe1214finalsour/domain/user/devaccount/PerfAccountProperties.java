package com.back.nbe1214finalsour.domain.user.devaccount;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * 부하 테스트 계정 ({@code perf-account.*}). 앱이 시작될 때 공개 학교 여러 곳에 계정을 나눠 만든다 (perf/README.md).
 * 켜기·비밀번호·학교당 개수는 application.yaml에서 {@code dev-account.*} 값을 그대로 받는다.
 *
 * @param enabled       false면 아무것도 하지 않는다 ({@code DEV_ACCOUNT_ENABLED})
 * @param password      모든 부하 테스트 계정의 원문 비밀번호 ({@code DEV_ACCOUNT_PASSWORD}). 비어 있으면 만들지 않는다.
 *                      회원가입과 같은 비밀번호 규칙을 지켜야 한다
 * @param universities  계정을 넣을 공개 학교 수 (application.yaml에서 100곳으로 고정). 숨김 학교와 학과·도메인이 없는 학교는 건너뛰고 ID 순으로 고른다
 * @param perUniversity 학교마다 만들 계정 수 ({@code DEV_ACCOUNT_DEMO_COUNT})
 */
@Validated
@ConfigurationProperties("perf-account")
public record PerfAccountProperties(
        boolean enabled,
        String password,
        @Min(0) @Max(500) int universities,
        @Min(0) @Max(1000) int perUniversity) {

    public boolean hasPassword() {
        return password != null && !password.isBlank();
    }

    /** 비밀번호를 로그에 남기지 않는다 */
    @Override
    public String toString() {
        return "PerfAccountProperties[enabled=" + enabled + ", password=***, universities=" + universities + ", perUniversity=" + perUniversity + "]";
    }
}
