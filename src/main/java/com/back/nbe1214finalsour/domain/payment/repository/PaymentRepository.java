package com.back.nbe1214finalsour.domain.payment.repository;

import com.back.nbe1214finalsour.domain.payment.entity.Payment;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

public interface PaymentRepository extends JpaRepository<Payment, Long> {

    /**
     * READY인 본인 주문만 ABORTED로 바꾸고 결제창 실패 코드·메시지를 남긴다. updated_at은 트리거가 채운다.
     * 상태 확인과 변경을 UPDATE 한 번으로 하므로, 승인(READY → IN_PROGRESS)과 동시에 와도 한쪽만 1을 받는다.
     * 벌크 UPDATE는 영속성 컨텍스트를 거치지 않으므로 앞뒤로 flush·clear 해서 같은 트랜잭션의 엔티티가 옛 상태로 남지 않게 한다.
     *
     * @return 바뀐 행 수. 0이면 주문이 없거나, 남의 주문이거나, READY가 아니다
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = """
            UPDATE payment
               SET status = 'ABORTED', fail_code = :failCode, fail_message = :failMessage
             WHERE order_id = :orderId
               AND user_id = :userId
               AND status = 'READY'
            """, nativeQuery = true)
    int abortIfReady(@Param("orderId") String orderId, @Param("userId") Long userId,
                     @Param("failCode") String failCode, @Param("failMessage") String failMessage);

    // 실패 기록 UPDATE가 0행일 때 이유를 가리려고 주문을 찾는다 (uk_payment_order_id로 한 행)
    Optional<Payment> findByOrderId(String orderId);

    /**
     * READY인 본인 주문이고 금액이 같을 때만 IN_PROGRESS로 바꾸고 토스 결제 키를 저장한다.
     * 같은 주문에 승인 요청이 동시에 와도 한쪽만 1을 받는다.
     *
     * @return 바뀐 행 수. 0이면 주문이 없거나, 남의 주문이거나, 금액이 다르거나, READY가 아니다
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = """
            UPDATE payment
               SET status = 'IN_PROGRESS', payment_key = :paymentKey
             WHERE order_id = :orderId
               AND user_id = :userId
               AND amount = :amount
               AND status = 'READY'
            """, nativeQuery = true)
    int startIfReady(@Param("orderId") String orderId, @Param("userId") Long userId,
                     @Param("amount") long amount, @Param("paymentKey") String paymentKey);


    /**
     * IN_PROGRESS 주문만 DONE으로 바꾸고 토스의 결제수단·승인 시각을 저장한다.
     * 스케줄러가 같은 주문을 먼저 처리했으면 0이 되어 충전이 두 번 일어나지 않는다.
     *
     * @return 바뀐 행 수. 0이면 IN_PROGRESS가 아니다
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = """
            UPDATE payment
               SET status = 'DONE', method = :method, approved_at = :approvedAt
             WHERE order_id = :orderId
               AND status = 'IN_PROGRESS'
            """, nativeQuery = true)
    int completeIfInProgress(@Param("orderId") String orderId, @Param("method") String method,
                             @Param("approvedAt") OffsetDateTime approvedAt);

    /**
     * IN_PROGRESS 주문만 ABORTED로 바꾸고 토스의 거절 코드·메시지를 저장한다.
     *
     * @return 바뀐 행 수. 0이면 IN_PROGRESS가 아니다 (스케줄러가 먼저 처리함)
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = """
            UPDATE payment
               SET status = 'ABORTED', fail_code = :failCode, fail_message = :failMessage
             WHERE order_id = :orderId
               AND status = 'IN_PROGRESS'
            """, nativeQuery = true)
    int abortIfInProgress(@Param("orderId") String orderId, @Param("failCode") String failCode,
                          @Param("failMessage") String failMessage);

    /**
     * 기준 시각보다 먼저 만들어졌는데 아직 READY인 주문을 EXPIRED로 바꾼다.
     * 승인 시작(READY → IN_PROGRESS)과 겹쳐도 행 잠금 때문에 한쪽만 바뀐다.
     *
     * @return 만료시킨 주문 수
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = """
            UPDATE payment
               SET status = 'EXPIRED'
             WHERE status = 'READY'
               AND created_at < :before
            """, nativeQuery = true)
    int expireReadyBefore(@Param("before") OffsetDateTime before);

    /**
     * IN_PROGRESS가 된 시각이 기준 시각보다 이전인 주문을 오래된 순으로 최대 limit건 찾는다. 승인 결과를 모른 채 남은 주문을 토스에 다시 묻기 위해 쓴다.
     * updated_at은 IN_PROGRESS로 바뀐 시각이다 (startIfReady 때 트리거가 채움).
     * 정렬이 없으면 어떤 행이 잘릴지 정해지지 않아 오래된 주문이 계속 밀릴 수 있어서 오래된 순으로 자른다.
     */
    @Query(value = """
            SELECT *
              FROM payment
             WHERE status = 'IN_PROGRESS'
               AND updated_at < :before
             ORDER BY updated_at
             LIMIT :limit
            """, nativeQuery = true)
    List<Payment> findInProgressUpdatedBefore(@Param("before") OffsetDateTime before, @Param("limit") int limit);

    /**
     * 회원의 결제 주문을 생성 시각 최신순으로 한 페이지 가져온다 (결제 내역). 생성 시각이 같으면 id가 큰 것부터.
     * idx_payment_user_created (user_id, created_at DESC)를 탄다.
     */
    Page<Payment> findByUserIdOrderByCreatedAtDescIdDesc(Long userId, Pageable pageable);
}
