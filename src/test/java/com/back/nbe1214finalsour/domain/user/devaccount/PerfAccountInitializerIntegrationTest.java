package com.back.nbe1214finalsour.domain.user.devaccount;

import com.back.nbe1214finalsour.IntegrationTest;
import com.back.nbe1214finalsour.domain.auth.repository.UniDomainRepository;
import com.back.nbe1214finalsour.domain.university.entity.University;
import com.back.nbe1214finalsour.domain.university.repository.DepartmentRepository;
import com.back.nbe1214finalsour.domain.university.repository.UniversityRepository;
import com.back.nbe1214finalsour.domain.user.entity.User;
import com.back.nbe1214finalsour.domain.user.repository.UserRepository;
import com.back.nbe1214finalsour.global.crypto.EmailHasher;
import com.back.nbe1214finalsour.global.redis.RedisKey;
import com.back.nbe1214finalsour.global.security.Role;
import jakarta.validation.Validator;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Clock;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 부하 테스트 계정 자동 등록. 공개 학교 여러 곳에 나눠 만들고, 실제 로그인 API로 확인한다.
 *
 * <p>테스트 설정은 {@code dev-account.enabled=false}라 앱이 뜰 때는 만들지 않는다. 여기서는 설정을 직접 넣어 실행한다.
 */
@IntegrationTest
@AutoConfigureMockMvc
class PerfAccountInitializerIntegrationTest {

    private static final String PASSWORD = "Admin123!";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private StringRedisTemplate redis;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private UniversityRepository universityRepository;
    @Autowired
    private DepartmentRepository departmentRepository;
    @Autowired
    private UniDomainRepository uniDomainRepository;
    @Autowired
    private EmailHasher emailHasher;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private Validator validator;
    @Autowired
    private Clock clock;

    @AfterEach
    void tearDown() {
        for (int u = 1; u <= 3; u++) {
            for (int n = 1; n <= 3; n++) {
                String hash = emailHasher.hash(email(u, n));
                jdbcTemplate.queryForList("SELECT id FROM users WHERE email_hash = ?", Long.class, hash)
                        .forEach(id -> redis.delete(RedisKey.AUTH_SESSION.of(id)));
                jdbcTemplate.update("DELETE FROM refresh_token WHERE user_id IN (SELECT id FROM users WHERE email_hash = ?)", hash);
                jdbcTemplate.update("DELETE FROM users WHERE email_hash = ?", hash);
            }
        }
        jdbcTemplate.update("DELETE FROM users WHERE nickname = ?", "선점닉네임");
    }

    @Test
    @DisplayName("공개 학교 N곳에 M개씩, 학교 도메인 이메일·학교이름+번호 닉네임으로 그 학교·학과 소속 USER 계정을 만들고 로그인된다")
    void createsAccountsAcrossPublicUniversities() throws Exception {
        int created = initializer(properties(true, PASSWORD, 3, 2)).createIfAbsent();

        assertThat(created).isEqualTo(6);
        Set<Long> universityIds = new HashSet<>();
        for (int u = 1; u <= 3; u++) {
            University school = eligibleUniversities().get(u - 1);
            for (int n = 1; n <= 2; n++) {
                User user = find(u, n);
                assertThat(school.isHidden()).as("숨김 학교(와플대학교)에는 만들지 않는다").isFalse();
                assertThat(user.getUniversityId()).isEqualTo(school.getId());
                assertThat(departmentRepository.findById(user.getDepartmentId()).orElseThrow().getUniversity().getId())
                        .isEqualTo(school.getId());
                assertThat(user.getRole()).isEqualTo(Role.USER);
                assertThat(user.getNickname()).isEqualTo(PerfAccountInitializer.nickname(school.getName(), n));
            }
            universityIds.add(school.getId());
        }
        assertThat(universityIds).as("학교마다 다른 학교").hasSize(3);
        assertThat(userRepository.existsByEmailHashAndDeletedAtIsNull(emailHasher.hash(email(1, 3)))).isFalse();

        University second = eligibleUniversities().get(1);
        login(email(2, 1), PASSWORD)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.nickname").value(PerfAccountInitializer.nickname(second.getName(), 1)))
                .andExpect(jsonPath("$.data.user.universityId").value(second.getId()))
                .andExpect(jsonPath("$.data.user.role").value("USER"));
    }

    @Test
    @DisplayName("이메일은 학교 부분+번호@학교 도메인이고, 학교 부분 앞의 하위 도메인은 뺀다")
    void emailUsesSchoolDomain() {
        assertThat(PerfAccountInitializer.email("catholic.ac.kr", 1)).isEqualTo("catholic1@catholic.ac.kr");
        assertThat(PerfAccountInitializer.email("student.kyungnam.ac.kr", 50)).isEqualTo("kyungnam50@kyungnam.ac.kr");
        assertThat(PerfAccountInitializer.email("office.kaya.ac.kr", 3)).isEqualTo("kaya3@kaya.ac.kr");
        assertThat(PerfAccountInitializer.email("kiu.kr", 7)).isEqualTo("kiu7@kiu.kr");
    }

    @Test
    @DisplayName("닉네임은 학교이름+번호이고, 12자를 넘으면 학교 이름 뒤를 잘라 맞춘다")
    void nicknameIsUniversityNamePlusNumber() {
        assertThat(PerfAccountInitializer.nickname("가톨릭대학교", 1)).isEqualTo("가톨릭대학교1");
        assertThat(PerfAccountInitializer.nickname("가톨릭대학교", 50)).isEqualTo("가톨릭대학교50");
        assertThat(PerfAccountInitializer.nickname("가나다라마바사아자차카타", 50)).isEqualTo("가나다라마바사아자차50");
        assertThat(PerfAccountInitializer.nickname("가나다라마바사아자차카타", 5)).isEqualTo("가나다라마바사아자차카5");
    }

    @Test
    @DisplayName("다시 실행하면 이미 있는 계정은 그대로 두고 없는 번호만 만든다")
    void secondRunCreatesOnlyMissing() throws Exception {
        initializer(properties(true, PASSWORD, 2, 1)).createIfAbsent();

        int created = initializer(properties(true, "Chang3d!pw", 2, 2)).createIfAbsent();

        assertThat(created).isEqualTo(2);
        login(email(1, 1), PASSWORD).andExpect(status().isOk());
        login(email(1, 2), "Chang3d!pw").andExpect(status().isOk());
        assertThat(find(1, 1).getUniversityId()).as("다시 실행해도 같은 학교에 만든다")
                .isEqualTo(find(1, 2).getUniversityId());
    }

    @Test
    @DisplayName("꺼져 있거나 비밀번호가 없거나 개수가 0이면 만들지 않고, 닉네임을 다른 회원이 쓰면 그 번호만 건너뛴다")
    void skipsWhenDisabledOrNicknameTaken() {
        assertThat(initializer(properties(false, PASSWORD, 2, 2)).createIfAbsent()).isZero();
        assertThat(initializer(properties(true, null, 2, 2)).createIfAbsent()).isZero();
        assertThat(initializer(properties(true, " ", 2, 2)).createIfAbsent()).isZero();
        assertThat(initializer(properties(true, PASSWORD, 0, 2)).createIfAbsent()).isZero();
        assertThat(initializer(properties(true, PASSWORD, 2, 0)).createIfAbsent()).isZero();
        assertThat(userRepository.existsByEmailHashAndDeletedAtIsNull(
                emailHasher.hash(email(1, 1)))).isFalse();

        // 1번 학교 2번 계정의 닉네임을 다른 회원이 먼저 쓴다
        initializer(properties(true, PASSWORD, 1, 1)).createIfAbsent();
        jdbcTemplate.update("UPDATE users SET nickname = ? WHERE email_hash = ?",
                PerfAccountInitializer.nickname(eligibleUniversities().getFirst().getName(), 2),
                emailHasher.hash(email(1, 1)));

        int created = initializer(properties(true, PASSWORD, 1, 3)).createIfAbsent();

        assertThat(created).isEqualTo(1);
        assertThat(userRepository.existsByEmailHashAndDeletedAtIsNull(
                emailHasher.hash(email(1, 2)))).isFalse();
        assertThat(userRepository.existsByEmailHashAndDeletedAtIsNull(
                emailHasher.hash(email(1, 3)))).isTrue();
    }

    @Test
    @DisplayName("비밀번호가 가입 규칙에 맞지 않으면 설정 오류로 시작에 실패하고, 비밀번호는 메시지에 남기지 않는다")
    void failsOnInvalidPassword() {
        assertThatThrownBy(() -> initializer(properties(true, "short", 1, 1)).createIfAbsent())
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("DEV_ACCOUNT_PASSWORD")
                .hasMessageNotContaining("short");
    }

    private User find(int u, int n) {
        return userRepository.findByEmailHashAndDeletedAtIsNull(emailHasher.hash(email(u, n))).orElseThrow();
    }

    /** u번째로 고른 학교의 n번 계정 이메일 */
    private String email(int u, int n) {
        University school = eligibleUniversities().get(u - 1);
        String domain = uniDomainRepository.findByUniversityIdOrderByIdAsc(school.getId()).getFirst().getDomain();
        return EmailHasher.normalize(PerfAccountInitializer.email(domain, n));
    }

    /** 숨김이 아니고 학과·도메인이 모두 있는 학교 앞 3곳 (ID 순) */
    private List<University> eligibleUniversities() {
        List<University> result = new ArrayList<>();
        for (University university : universityRepository.findByHiddenFalseOrderByIdAsc()) {
            if (result.size() == 3) {
                break;
            }
            if (!departmentRepository.findByUniversity_IdOrderByNameAsc(university.getId()).isEmpty()
                    && !uniDomainRepository.findByUniversityIdOrderByIdAsc(university.getId()).isEmpty()) {
                result.add(university);
            }
        }
        return result;
    }

    private PerfAccountInitializer initializer(PerfAccountProperties properties) {
        return new PerfAccountInitializer(properties, userRepository, universityRepository, departmentRepository,
                uniDomainRepository, emailHasher, passwordEncoder, validator, clock);
    }

    private static PerfAccountProperties properties(boolean enabled, String password, int universities,
            int perUniversity) {
        return new PerfAccountProperties(enabled, password, universities, perUniversity);
    }

    private ResultActions login(String email, String password) throws Exception {
        return mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"));
    }
}
