package com.back.nbe1214finalsour.domain.credit.service;

import com.back.nbe1214finalsour.domain.credit.entity.CreditHistoryType;
import com.back.nbe1214finalsour.domain.credit.repository.CreditHistoryRepository;
import com.back.nbe1214finalsour.domain.credit.repository.CreditHistoryRow;
import com.back.nbe1214finalsour.domain.credit.repository.CreditWallet;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;

import java.time.OffsetDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;

@ExtendWith(MockitoExtension.class)
class CreditHistoryServiceTest {

    private static final Long USER_ID = 1L;

    @Mock
    private CreditHistoryRepository creditHistoryRepository;

    @Mock
    private CreditWallet creditWallet;

    @InjectMocks
    private CreditHistoryService creditHistoryService;

    @Test
    @DisplayName("내 크레딧 내역을 조회하면 요청한 페이지의 내역과 현재 잔액을 함께 돌려준다")
    void getMyHistoryReturnsPageAndBalance() {
        // given: 2번째 페이지(page 1), 크기 10, 전체 11건이라 2번째 페이지에는 가장 오래된 1건만 있다.
        // 크레딧은 충전으로만 생기므로 가장 오래된 내역은 첫 충전이다
        PageRequest pageRequest = PageRequest.of(1, 10);
        CreditHistoryRow firstCharge = new CreditHistoryRow(1L, CreditHistoryType.CHARGE, 5000L, 5000L,
                null, null, "b6f1e2d3-8a7c-4b5e-9f0a-1c2d3e4f5a6b", OffsetDateTime.parse("2026-11-20T10:00:00+09:00"));
        Page<CreditHistoryRow> stored = new PageImpl<>(List.of(firstCharge), pageRequest, 11);
        given(creditHistoryRepository.findPageByUserId(USER_ID, pageRequest)).willReturn(stored);
        given(creditWallet.findBalance(USER_ID)).willReturn(1100L);

        // when
        CreditHistoryResult result = creditHistoryService.getMyHistory(USER_ID, 1, 10);

        // then
        assertThat(result.histories()).isSameAs(stored);
        assertThat(result.creditBalance()).isEqualTo(1100L);
    }
}