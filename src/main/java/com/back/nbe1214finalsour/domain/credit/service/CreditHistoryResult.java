package com.back.nbe1214finalsour.domain.credit.service;

import com.back.nbe1214finalsour.domain.credit.repository.CreditHistoryRow;
import org.springframework.data.domain.Page;

// 크레딧 내역 조회 결과. 내역 한 페이지와 현재 잔액을 같은 시점 값으로 담는다
public record CreditHistoryResult(
        Page<CreditHistoryRow> histories,
        long creditBalance
) {
}