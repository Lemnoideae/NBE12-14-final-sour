package com.back.nbe1214finalsour.domain.campus;

import com.back.nbe1214finalsour.domain.campus.controller.CampusSnapshotController;
import com.back.nbe1214finalsour.domain.campus.service.CampusSnapshotService;
import com.back.nbe1214finalsour.domain.click.service.ClickActivityService;
import com.back.nbe1214finalsour.domain.item.service.ActiveEffectService;
import com.back.nbe1214finalsour.domain.university.service.UniversityQueryService;
import com.back.nbe1214finalsour.global.exception.GlobalExceptionHandler;
import com.back.nbe1214finalsour.global.security.*;
import com.back.nbe1214finalsour.global.security.jwt.JwtProvider;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import java.util.Optional;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(CampusSnapshotController.class)
@Import({CampusSnapshotService.class, SecurityConfig.class, CorsConfig.class, JwtProvider.class,
        ApiAuthenticationEntryPoint.class, ApiAccessDeniedHandler.class, ApiResponseWriter.class, GlobalExceptionHandler.class})
class CampusSnapshotControllerTest {
    @Autowired MockMvc mvc;
    @Autowired JwtProvider jwt;
    @MockitoBean LoginSessionStore sessionStore;
    @MockitoBean ClickActivityService activity;
    @MockitoBean UniversityQueryService detail;
    @MockitoBean ActiveEffectService effect;

    private String token() {
        return "Bearer " + jwt.createAccessToken(new AuthUser(1L, 7L, 34L, Role.USER), null);
    }

    @Test
    void anonymousIsUnauthorized() throws Exception {
        // given, when, then
        mvc.perform(get("/api/v1/campus/me").param("include", "activity"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void missingIncludeIsInvalid() throws Exception {
        // given, when, then
        mvc.perform(get("/api/v1/campus/me").header("Authorization", token()))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("COMMON_INVALID_INPUT"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", " ", "other", "activity,", "activity,other"})
    void invalidInclude(String include) throws Exception {
        // given, when, then
        mvc.perform(get("/api/v1/campus/me").header("Authorization", token()).param("include", include))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("COMMON_INVALID_INPUT"));
    }

    @Test
    void responseHasAllFields() throws Exception {
        // given
        given(effect.findActive(1L)).willReturn(Optional.empty());
        // when, then
        mvc.perform(get("/api/v1/campus/me").header("Authorization", token()).param("include", "EFFECT,effect"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.activity").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.data.detail").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.data.effect").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.data.failed").isArray())
                .andExpect(jsonPath("$.data.failed.length()").value(0));
    }
}
