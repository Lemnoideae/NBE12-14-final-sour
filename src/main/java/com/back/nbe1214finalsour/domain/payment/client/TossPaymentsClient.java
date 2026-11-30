package com.back.nbe1214finalsour.domain.payment.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.util.Base64;

// 토스페이먼츠 승인·조회 API를 부르고 응답을 TossConfirmResult로 분류한다. 분류 기준은 토스 공식 에러 코드 목록(결제 승인·결제 조회)이다
@Slf4j
public class TossPaymentsClient {

    static final String CONFIRM_URL = "https://api.tosspayments.com/v1/payments/confirm";
    static final String LOOKUP_URL = "https://api.tosspayments.com/v1/payments/{paymentKey}";

    private final RestClient restClient;
    private final String authorization;

    public TossPaymentsClient(RestClient restClient, String secretKey) {
        // 환경 변수가 TOSS_SECRET_KEY= 처럼 비어 있으면 자리 표시자는 풀리므로 여기서 막는다
        if (secretKey == null || secretKey.isBlank()) {
            throw new IllegalStateException("TOSS_SECRET_KEY 환경 변수가 비어 있습니다");
        }
        this.restClient = restClient;
        // 토스 인증 헤더: 시크릿 키 뒤에 콜론을 붙여 Base64로 인코딩한다 (비밀번호 자리는 비움)
        String encoded = Base64.getEncoder().encodeToString((secretKey + ":").getBytes(StandardCharsets.UTF_8));
        this.authorization = "Basic " + encoded;
    }

    public TossConfirmResult confirm(String paymentKey, String orderId, long amount) {
        try {
            return restClient.post()
                    .uri(CONFIRM_URL)
                    .header(HttpHeaders.AUTHORIZATION, authorization)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(new ConfirmRequest(paymentKey, orderId, amount))
                    // exchange: 4xx·5xx에서 예외를 던지지 않고 응답을 직접 받아 classify에 넘긴다
                    .exchange((request, response) -> classify(response));
        } catch (RestClientException e) {
            // 연결 실패·응답 시간 초과(ResourceAccessException), JSON이 아닌 응답 등. 토스가 처리했는지 알 수 없다
            return unknown(null, e.getClass().getSimpleName());
        }
    }

    // 결제 키로 결제를 조회해 승인 결과와 같은 종류로 분류한다. 위젯 시크릿 키(gsk)로는 orderId 조회를 부를 수 없어서 결제 키로 조회한다
    public TossConfirmResult lookup(String paymentKey) {
        try {
            return restClient.get()
                    .uri(LOOKUP_URL, paymentKey)
                    .header(HttpHeaders.AUTHORIZATION, authorization)
                    .exchange((request, response) -> classifyLookup(response));
        } catch (RestClientException e) {
            // 연결 실패·응답 시간 초과 등. 결과를 모르니 다음 회차에 다시 조회한다
            return unknown(null, e.getClass().getSimpleName());
        }
    }

    // 상태 코드로 먼저 나눈다. 4xx·5xx는 승인과 같게 분류한다
    private TossConfirmResult classifyLookup(RestClient.RequestHeadersSpec.ConvertibleClientHttpResponse response)
            throws IOException {
        HttpStatusCode status = response.getStatusCode();
        if (status.is2xxSuccessful()) {
            return classifyLookupSuccess(response.bodyTo(PaymentBody.class));
        }
        if (status.is4xxClientError()) {
            return classifyError(response.bodyTo(ErrorBody.class), status);
        }
        return unknown(null, "HTTP " + status.value());
    }

    // 조회는 승인과 달리 200에 실패 상태(ABORTED·EXPIRED·CANCELED)도 담겨 온다
    private TossConfirmResult classifyLookupSuccess(@Nullable PaymentBody body) {
        if (body == null || body.status() == null) {
            return unknown(null, "조회 본문에 status 없음");
        }

        if (body.status().equals("IN_PROGRESS")) {
            // 토스가 아직 결과를 내지 않았다. 10분 안에 승인되지 않으면 토스가 EXPIRED로 바꾸므로 그때 닫힌다
            return unknown(null, "조회 상태: IN_PROGRESS");
        }

        if (body.status().equals("DONE")) {
            return classifySuccess(body); // DONE 처리는 승인과 같다 (approvedAt이 없으면 결과 모름)
        }

        if (body.status().equals("ABORTED")) {
            Failure failure = body.failure();
            if (failure == null) {
                // 실패 객체 없이 오면 상태 이름이라도 남긴다
                return rejected("ABORTED", null);
            }
            return rejected(failure.code(), failure.message());
        }

        if (body.status().equals("EXPIRED")) {
            // 승인 유효시간(인증 후 10분)이 지나 토스가 만료 시킨 결제. 돈이 나가지 않았음
            return rejected("EXPIRED", "토스 결제 만료");
        }
        if (body.status().equals("CANCELED")) {
            // 사람이 토스 상점관리자에서 취소한 결제. 우리 CANCELED는 DONE에서만 전환되므로 ABORTED
            return rejected("CANCELED", "토스 결제 취소");
        }

        // 여기까지 왔으면 매핑에 없는 상태다. 정상 흐름에서 오지 않으니 사람이 보게 남긴다
        log.error("매핑에 없는 토스 결제 상태, 정리하지 않고 둔다: status={}", body.status());
        return unknown(null, "조회 상태: " + body.status());
    }

    // 상태 코드로 먼저 나누고, 본문을 읽어 세부 분류한다
    private TossConfirmResult classify(RestClient.RequestHeadersSpec.ConvertibleClientHttpResponse response)
            throws IOException {
        HttpStatusCode status = response.getStatusCode();
        if (status.is2xxSuccessful()) {
            return classifySuccess(response.bodyTo(PaymentBody.class));
        }
        if (status.is4xxClientError()) {
            return classifyError(response.bodyTo(ErrorBody.class), status);
        }
        // 5xx와 그 밖의 상태 코드는 토스가 처리했는지 알 수 없다
        return unknown(null, "HTTP " + status.value());
    }

    // 200이어도 DONE이 아니면 결제가 끝난 게 아니다 (예: 가상계좌 WAITING_FOR_DEPOSIT). 충전하지 않도록 결과 모름으로 둔다
    private TossConfirmResult classifySuccess(@Nullable PaymentBody body) {
        if (body == null || !"DONE".equals(body.status()) || body.approvedAt() == null) {
            String received = body == null ? "본문 없음" : body.status();
            return unknown(null, "200인데 DONE 아님: " + received);
        }
        OffsetDateTime approvedAt = OffsetDateTime.parse(body.approvedAt());
        return new TossConfirmResult(TossConfirmResult.Type.APPROVED, body.method(), approvedAt, null, null);
    }

    private TossConfirmResult classifyError(@Nullable ErrorBody body, HttpStatusCode status) {
        if (body == null || body.code() == null) {
            return unknown(null, "에러 본문 없음: HTTP " + status.value());
        }
        String code = body.code();
        if (isKeyError(code)) {
            return new TossConfirmResult(TossConfirmResult.Type.KEY_ERROR, null, null, code, body.message());
        }
        if (isOutcomeUnknown(code)) {
            return unknown(code, body.message());
        }
        return new TossConfirmResult(TossConfirmResult.Type.REJECTED, null, null, code, body.message());
    }


    // 우리 시크릿 키 설정이 잘못됐을 때의 코드 (토스 공식 에러 목록)
    private boolean isKeyError(String code) {
        if (code.equals("UNAUTHORIZED_KEY")) {
            return true;
        }
        if (code.equals("INVALID_API_KEY")) {
            return true;
        }
        if (code.equals("INCORRECT_BASIC_AUTH_FORMAT")) {
            return true;
        }
        if (code.equals("NOT_FOUND_MERCHANT")) {
            return true; // 토스가 이 키로 상점을 찾지 못함 (예: gsk 키로 orderId 조회). 결제가 있는지 알 수 없다
        }
        return false;
    }

    // 4xx인데 승인 여부를 확정할 수 없는 코드 (토스 공식 에러 목록)
    private boolean isOutcomeUnknown(String code) {
        if (code.equals("ALREADY_PROCESSED_PAYMENT")) {
            return true; // 앞선 승인이 이미 성공했을 수 있다
        }
        if (code.equals("ALREADY_PROCESSING_REQUEST")) {
            return true; // 처리 중이다
        }
        if (code.equals("PROVIDER_ERROR")) {
            return true; // 일시 오류
        }
        if (code.equals("FORBIDDEN_CONSECUTIVE_REQUEST")) {
            return true; // 반복 요청 차단. 결제 결과가 아니라 잠시 뒤 다시 하라는 뜻이다
        }
        return false;
    }

    // 결과 모름을 만든다. 같은 모양이 여러 곳에서 나와서 한 곳에 모았다
    private TossConfirmResult unknown(@Nullable String code, @Nullable String reason) {
        return new TossConfirmResult(TossConfirmResult.Type.UNKNOWN, null, null, code, reason);
    }

    // 거절을 만든다. 조회에서 실패 상태가 여러 개라 한 곳에 모았다
    private TossConfirmResult rejected(@Nullable String code, @Nullable String message) {
        return new TossConfirmResult(TossConfirmResult.Type.REJECTED, null, null, code, message);
    }

    // 토스 승인 요청 본문 { paymentKey, orderId, amount }
    private record ConfirmRequest(String paymentKey, String orderId, long amount) {}

    // 토스 Payment 객체 중 쓰는 필드만 읽는다. failure는 조회에서 ABORTED일 때 채워진다
    @JsonIgnoreProperties(ignoreUnknown = true)
    private record PaymentBody(@Nullable String status, @Nullable String method, @Nullable String approvedAt, @Nullable Failure failure) {}

    // 토스 Payment 객체의 failure { code, message }
    @JsonIgnoreProperties(ignoreUnknown = true)
    private record Failure(@Nullable String code, @Nullable String message) {}

    // 토스 에러 응답 { code, message }
    @JsonIgnoreProperties(ignoreUnknown = true)
    private record ErrorBody(@Nullable String code, @Nullable String message) {}
}
