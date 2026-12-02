package com.back.nbe1214finalsour.domain.credit.controller;

import com.back.nbe1214finalsour.domain.credit.controller.docs.CreditHistoryApiDocs;
import com.back.nbe1214finalsour.domain.credit.dto.CreditHistoryResponse;
import com.back.nbe1214finalsour.domain.credit.service.CreditHistoryResult;
import com.back.nbe1214finalsour.domain.credit.service.CreditHistoryService;
import com.back.nbe1214finalsour.global.response.ApiResponse;
import com.back.nbe1214finalsour.global.security.AuthUser;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/credits")
@RequiredArgsConstructor
public class CreditHistoryController implements CreditHistoryApiDocs {

    private final CreditHistoryService creditHistoryService;




    // 크레딧 내역. 내 충전·사용 내역을 생성 시각 최신순으로 한 페이지, 현재 잔액과 함께 응답한다
    @GetMapping("/me/history")
    public ApiResponse<CreditHistoryResponse> getMyHistory(
            @AuthenticationPrincipal AuthUser user,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        CreditHistoryResult result = creditHistoryService.getMyHistory(user.userId(), page, size);
        return ApiResponse.ok(new CreditHistoryResponse(result));
    }
}