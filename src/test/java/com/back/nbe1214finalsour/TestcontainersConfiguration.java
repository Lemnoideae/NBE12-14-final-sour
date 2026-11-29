package com.back.nbe1214finalsour;

import com.back.nbe1214finalsour.global.redis.RedisKey;
import io.floci.testcontainers.FlociContainer;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.context.ImportTestcontainers;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * 통합 테스트 공용 컨테이너.
 *
 * <p>컨테이너를 static 필드로 두고 {@code @ImportTestcontainers}로 가져온다. static이라 JVM에 하나씩만 생기므로,
 * 테스트 설정(@MockitoBean, RANDOM_PORT 등)이 달라 애플리케이션 컨텍스트가 여러 개 떠도 모든 컨텍스트가 같은 컨테이너를 쓴다.
 * ({@code @Bean}으로 두면 컨텍스트마다 컨테이너를 새로 띄운다)
 *
 * <p>주의: 컨텍스트가 닫히면 Spring Boot가 이 컨테이너들도 닫는다. 지금은 모든 컨텍스트가 테스트가 다 끝난 뒤에 닫혀서 문제가 없지만,
 * {@code @DirtiesContext}로 중간에 컨텍스트를 닫으면 그 뒤 테스트들이 꺼진 컨테이너에 붙어 실패한다. {@code @DirtiesContext}를 쓰지 않는다.
 */
@TestConfiguration(proxyBeanMethods = false)
@ImportTestcontainers
class TestcontainersConfiguration {

    // 이미지 버전 (이슈 #26). latest를 쓰면 받는 시점마다 버전이 바뀌므로 고정한다.
    // compose.yaml과 같은 태그를 써야 한다 (ContainerImageVersionTest가 검사).
    // Postgres: 운영 RDS(sour-postgres)와 같은 PostgreSQL 17 (2026-11-27 확인: 17.9, Terraform db_engine_version = "17").
    // V1__init.sql 머리말의 "PostgreSQL 16"은 적용된 마이그레이션이라 고치지 않는다. 주 버전만 고정해 17.x 패치는 따라간다
    static final String POSTGRES_IMAGE = "postgres:17";
    // Redis: 운영과 같은 7.4 (Terraform redis_image = "redis:7.4", 2026-11-27). 마이너 버전에서 동작이 바뀔 수 있어
    // 7.4까지 고정하고 패치만 따라간다
    static final String REDIS_IMAGE = "redis:7.4";
    // Floci: 묶음 태그(2, 2.5)가 없어 정확한 버전으로 고정한다
    static final String FLOCI_IMAGE = "floci/floci:2.5.0";

    // 컨텍스트들이 DB 하나를 같이 쓰고, 컨텍스트마다 HikariCP 풀(최대 10개, 처음부터 채워 둠)이 따로 있다. 필요한 연결 = 컨텍스트 수 × 10
    // 측정: 2026-11-29 통합 테스트 전체에서 컨텍스트 8개 → 80개. 한도 150은 컨텍스트 15개까지 들어가는 값이다 (여유 7개)
    // 컨텍스트가 16개를 넘으면 일부러 실패하게 둔 값이다. "sorry, too many clients already"나 연결 획득 실패로 통합 테스트가 깨지면,
    // 한도를 올리지 말고 컨텍스트가 늘어난 원인을 찾는다: 테스트 클래스에 따로 붙인 @MockitoBean·@MockitoSpyBean·@TestPropertySource 조합은
    // 컨텍스트를 새로 띄우므로 @IntegrationTest에 모은다. 컨텍스트 수는 테스트 로그의 캐시 통계(size)로 확인한다
    // fsync=off는 Testcontainers 기본 명령을 유지한 것
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(DockerImageName.parse(POSTGRES_IMAGE))
            .withCommand("postgres", "-c", "fsync=off", "-c", "max_connections=150");

    @ServiceConnection(name = "redis")
    static final GenericContainer<?> REDIS = new GenericContainer<>(DockerImageName.parse(REDIS_IMAGE)).withExposedPorts(6379);

    // S3 대신 쓰는 AWS 에뮬레이터 (로고 이미지 업로드). 인증 토큰 없이 쓸 수 있다
    @ServiceConnection
    static final FlociContainer FLOCI = new FlociContainer(DockerImageName.parse(FLOCI_IMAGE));

    @Bean
    ApplicationRunner markRedisReady(StringRedisTemplate redis) {
        return args -> redis.opsForValue().set(RedisKey.REDIS_READY.of(), "test");
    }
}