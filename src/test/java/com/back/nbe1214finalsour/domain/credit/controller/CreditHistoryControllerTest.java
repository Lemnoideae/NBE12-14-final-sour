package com.back.nbe1214finalsour.domain.credit.controller;

import com.back.nbe1214finalsour.domain.credit.entity.CreditHistoryType;
import com.back.nbe1214finalsour.domain.credit.repository.CreditHistoryRow;
import com.back.nbe1214finalsour.domain.credit.service.CreditHistoryResult;
import com.back.nbe1214finalsour.domain.credit.service.CreditHistoryService;
import com.back.nbe1214finalsour.global.exception.GlobalExceptionHandler;
import com.back.nbe1214finalsour.global.security.*;
import com.back.nbe1214finalsour.global.security.jwt.JwtProvider;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.stream.Stream;

import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.params.provider.Arguments.arguments;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.then;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(CreditHistoryController.class)
@Import({
        SecurityConfig.class,
        CorsConfig.class,
        JwtProvider.class,
        ApiAuthenticationEntryPoint.class,
        ApiAccessDeniedHandler.class,
        ApiResponseWriter.class,
        GlobalExceptionHandler.class
})
class CreditHistoryControllerTest {

    // 토큰의 회원: userId 1, universityId 7, departmentId 34
    private static final AuthUser USER = new AuthUser(1L, 7L, 34L, Role.USER);
    private static final String ORDER_ID = "b6f1e2d3-8a7c-4b5e-9f0a-1c2d3e4f5a6b";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtProvider jwtProvider;

    // SecurityConfig의 JWT 필터가 쓴다. sid 없는 토큰만 쓰므로 호출되지 않는다
    @MockitoBean
    private LoginSessionStore loginSessionStore;

    @MockitoBean
    private CreditHistoryService creditHistoryService;

    private String bearerToken() {
        return "Bearer " + jwtProvider.createAccessToken(USER, null);
    }

    @Test
    @DisplayName("내 크레딧 내역을 조회하면 200과 내역·페이지 정보·현재 잔액을 응답하고, 사용은 아이템을 충전은 주문번호를 담는다")
    void getMyHistoryReturns200WithHistories() throws Exception {
        // given: 크기 2로 첫 페이지. 전체 3건이라 가장 오래된 1건은 다음 페이지에 있다.
        // 5,000 충전 후 3,900 사용이라 현재 잔액은 1,100. 생성 시각은 UTC로 주고 응답은 KST여야 한다
        CreditHistoryRow use = new CreditHistoryRow(902L, CreditHistoryType.USE, 3900L, 1100L,
                5L, "학교 로고 꾸미기", null, OffsetDateTime.parse("2026-11-24T05:05:03Z"));
        CreditHistoryRow charge = new CreditHistoryRow(901L, CreditHistoryType.CHARGE, 5000L, 5000L,
                null, null, ORDER_ID, OffsetDateTime.parse("2026-11-24T05:04:58Z"));
        Page<CreditHistoryRow> histories = new PageImpl<>(List.of(use, charge), PageRequest.of(0, 2), 3);
        given(creditHistoryService.getMyHistory(1L, 0, 2)).willReturn(new CreditHistoryResult(histories, 1100L));

        // when
        ResultActions result = mockMvc.perform(get("/api/v1/credits/me/history")
                .param("page", "0")
                .param("size", "2")
                .header(HttpHeaders.AUTHORIZATION, bearerToken()));

        // then
        result.andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value("SUCCESS"))
                .andExpect(jsonPath("$.data.items.length()").value(2))
                .andExpect(jsonPath("$.data.items[0].creditHistoryId").value(902))
                .andExpect(jsonPath("$.data.items[0].type").value("USE"))
                .andExpect(jsonPath("$.data.items[0].amount").value(3900))
                .andExpect(jsonPath("$.data.items[0].balanceAfter").value(1100))
                .andExpect(jsonPath("$.data.items[0].item.id").value(5))
                .andExpect(jsonPath("$.data.items[0].item.name").value("학교 로고 꾸미기"))
                .andExpect(jsonPath("$.data.items[0].orderId").value(nullValue()))
                .andExpect(jsonPath("$.data.items[0].createdAt").value("2026-11-24T14:05:03+09:00"))
                .andExpect(jsonPath("$.data.items[1].creditHistoryId").value(901))
                .andExpect(jsonPath("$.data.items[1].type").value("CHARGE"))
                .andExpect(jsonPath("$.data.items[1].item").value(nullValue()))
                .andExpect(jsonPath("$.data.items[1].orderId").value(ORDER_ID))
                .andExpect(jsonPath("$.data.items[1].createdAt").value("2026-11-24T14:04:58+09:00"))
                .andExpect(jsonPath("$.data.page").value(0))
                .andExpect(jsonPath("$.data.size").value(2))
                .andExpect(jsonPath("$.data.totalCount").value(3))
                .andExpect(jsonPath("$.data.hasNext").value(true))
                .andExpect(jsonPath("$.data.creditBalance").value(1100));
    }

    @Test
    @DisplayName("page·size 없이 크레딧 내역을 조회하면 첫 페이지를 20개씩 조회한다")
    void getMyHistoryUsesDefaultPageAndSize() throws Exception {
        // given: 내역이 없는 회원. 크레딧은 충전으로만 생기니 잔액도 0이고, 내용 0건이니 전체도 0건
        Page<CreditHistoryRow> empty = new PageImpl<>(List.of(), PageRequest.of(0, 20), 0);
        given(creditHistoryService.getMyHistory(1L, 0, 20)).willReturn(new CreditHistoryResult(empty, 0L));

        // when
        ResultActions result = mockMvc.perform(get("/api/v1/credits/me/history")
                .header(HttpHeaders.AUTHORIZATION, bearerToken()));

        // then
        result.andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(0))
                .andExpect(jsonPath("$.data.page").value(0))
                .andExpect(jsonPath("$.data.size").value(20))
                .andExpect(jsonPath("$.data.totalCount").value(0))
                .andExpect(jsonPath("$.data.hasNext").value(false))
                .andExpect(jsonPath("$.data.creditBalance").value(0));
        then(creditHistoryService).should().getMyHistory(1L, 0, 20);
    }

    // 범위를 벗어난 page·size와 오류가 나야 하는 파라미터. 경계 바로 바깥 값 (page 0 이상, size 1~100)
    static Stream<Arguments> invalidPageRequests() {
        return Stream.of(
                arguments("page -1", "-1", "20", "page"),
                arguments("size 0", "0", "0", "size"),
                arguments("size 101", "0", "101", "size"));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("invalidPageRequests")
    @DisplayName("page가 음수거나 size가 1~100 밖이면 400 COMMON_INVALID_INPUT과 그 파라미터 오류를 응답하고 조회하지 않는다")
    void getMyHistoryRejectsOutOfRangePage(String caseName, String page, String size, String expectedField) throws Exception {
        // given: 스텁이 없다

        // when
        ResultActions result = mockMvc.perform(get("/api/v1/credits/me/history")
                .param("page", page)
                .param("size", size)
                .header(HttpHeaders.AUTHORIZATION, bearerToken()));

        // then
        result.andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("COMMON_INVALID_INPUT"))
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].field").value(expectedField));
        then(creditHistoryService).shouldHaveNoInteractions();
    }
}