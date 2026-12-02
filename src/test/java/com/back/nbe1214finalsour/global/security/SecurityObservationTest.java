package com.back.nbe1214finalsour.global.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.back.nbe1214finalsour.global.exception.GlobalExceptionHandler;
import com.back.nbe1214finalsour.global.response.ApiResponse;
import com.back.nbe1214finalsour.global.security.jwt.JwtProvider;
import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationHandler;
import io.micrometer.observation.ObservationRegistry;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Spring Security 관측이 꺼져 있는지 확인한다.
 * 필터마다 관측을 열고 닫아 클릭 부하에서 CPU 약 12%를 썼다 (perf/reports/2026-12-01-clicks-load.md).
 */
@WebMvcTest(controllers = SecurityObservationTest.TestController.class)
@Import({
        SecurityObservationTest.TestController.class,
        SecurityObservationTest.ObservationRecorderConfig.class,
        SecurityConfig.class,
        CorsConfig.class,
        JwtProvider.class,
        ApiAuthenticationEntryPoint.class,
        ApiAccessDeniedHandler.class,
        ApiResponseWriter.class,
        GlobalExceptionHandler.class
})
class SecurityObservationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private List<String> observedNames;

    /** SecurityConfig의 JWT 필터가 쓴다. 토큰 없이 요청하므로 호출되지 않는다 */
    @MockitoBean
    private LoginSessionStore loginSessionStore;

    @Test
    @WithMockUser
    @DisplayName("요청이 필터 체인과 인가를 거쳐도 spring.security 관측을 만들지 않는다")
    void noSecurityObservations() throws Exception {
        mockMvc.perform(get("/api/test/observation"))
                .andExpect(status().isOk());

        assertThat(observedNames).noneMatch(name -> name.startsWith("spring.security"));
    }

    @TestConfiguration
    static class ObservationRecorderConfig {

        @Bean
        List<String> observedNames() {
            return new CopyOnWriteArrayList<>();
        }

        /** 시작된 관측의 이름을 모두 기록하는 레지스트리. Security가 관측을 켜면 여기에 남는다 */
        @Bean
        ObservationRegistry observationRegistry(List<String> observedNames) {
            ObservationRegistry registry = ObservationRegistry.create();
            registry.observationConfig().observationHandler(new ObservationHandler<>() {
                @Override
                public void onStart(Observation.Context context) {
                    observedNames.add(context.getName());
                }

                @Override
                public boolean supportsContext(Observation.Context context) {
                    return true;
                }
            });
            return registry;
        }
    }

    @RestController
    static class TestController {

        @GetMapping("/api/test/observation")
        ApiResponse<Void> observation() {
            return ApiResponse.ok();
        }
    }
}
