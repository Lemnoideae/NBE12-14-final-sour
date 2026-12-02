package com.back.nbe1214finalsour.domain.credit.repository;

import com.back.nbe1214finalsour.domain.credit.entity.CreditHistory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CreditHistoryRepository extends JpaRepository<CreditHistory, Long> {

    /**
     * 회원의 크레딧 내역을 생성 시각 최신순으로 한 페이지 가져온다. 생성 시각이 같으면 id가 큰 것부터.
     * 사용(USE)은 user_item → item으로 아이템 id·이름을, 충전(CHARGE)은 payment로 주문번호를 한 쿼리에서 붙인다 (N+1 방지).
     * 붙는 테이블이 모두 내역 한 행당 최대 한 행이라 JOIN해도 행이 늘지 않아 페이징이 맞다.
     * idx_credit_history_user_created (user_id, created_at DESC)를 탄다.
     * 개수 쿼리는 JOIN 없이 따로 둔다. 붙는 테이블이 행 수를 바꾸지 않아 결과는 같고, DB의 JOIN 제거 최적화에 기대지 않기 위함.
     */
    @Query(value = """
            SELECT new com.back.nbe1214finalsour.domain.credit.repository.CreditHistoryRow(
                       h.id, h.type, h.amount, h.balanceAfter, i.id, i.name, p.orderId, h.createdAt)
              FROM CreditHistory h
              LEFT JOIN UserItem ui ON ui.id = h.userItemId
              LEFT JOIN Item i ON i.id = ui.itemId
              LEFT JOIN Payment p ON p.id = h.paymentId
             WHERE h.userId = :userId
             ORDER BY h.createdAt DESC, h.id DESC
            """,
            countQuery = """
            SELECT count(h)
             FROM CreditHistory h
            WHERE h.userId = :userId
            """
    )
    Page<CreditHistoryRow> findPageByUserId(@Param("userId") Long userId, Pageable pageable);
}
