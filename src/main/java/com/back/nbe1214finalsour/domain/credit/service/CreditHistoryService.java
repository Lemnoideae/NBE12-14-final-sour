package com.back.nbe1214finalsour.domain.credit.service;

import com.back.nbe1214finalsour.domain.credit.repository.CreditHistoryRepository;
import com.back.nbe1214finalsour.domain.credit.repository.CreditWallet;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class CreditHistoryService {

    private final CreditHistoryRepository creditHistoryRepository;
    private final CreditWallet creditWallet;

    // 내역과 잔액을 같은 시점 값으로 읽으려고 REPEATABLE_READ를 쓴다.
    // 기본값(READ COMMITTED)은 SQL마다 그 순간 값을 봐서, 내역을 읽고 잔액을 읽는 사이에 구매가 끝나면
    // 잔액은 줄었는데 그 구매 내역은 목록에 없는 화면이 나온다
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public CreditHistoryResult getMyHistory(Long userId, int page, int size) {
        return new CreditHistoryResult(
                this.creditHistoryRepository.findPageByUserId(userId, PageRequest.of(page, size)),
                this.creditWallet.findBalance(userId));
    }
}