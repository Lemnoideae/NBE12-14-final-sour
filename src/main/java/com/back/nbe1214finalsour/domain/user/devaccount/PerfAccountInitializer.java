package com.back.nbe1214finalsour.domain.user.devaccount;

import com.back.nbe1214finalsour.domain.auth.entity.UniDomain;
import com.back.nbe1214finalsour.domain.auth.repository.UniDomainRepository;
import com.back.nbe1214finalsour.domain.university.entity.Department;
import com.back.nbe1214finalsour.domain.university.entity.University;
import com.back.nbe1214finalsour.domain.university.repository.DepartmentRepository;
import com.back.nbe1214finalsour.domain.university.repository.UniversityRepository;
import com.back.nbe1214finalsour.domain.user.entity.User;
import com.back.nbe1214finalsour.domain.user.repository.UserRepository;
import com.back.nbe1214finalsour.domain.user.validation.Password;
import com.back.nbe1214finalsour.global.crypto.EmailHasher;
import com.back.nbe1214finalsour.global.security.Role;
import jakarta.validation.Validator;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * 앱이 시작될 때 부하 테스트 계정이 없으면 만든다. 시연 계정({@link DevAccountInitializer})은 모두 숨김 학교 한 곳이라
 * 클릭이 학교 순위 키 하나에 몰리므로, 공개 학교 {@code universities}곳에 {@code perUniversity}개씩 나눠 만든다.
 *
 * <p>이메일은 그 학교 도메인으로 만든다: {@code catholic.ac.kr} → {@code catholic1@catholic.ac.kr} ~ {@code catholic50@catholic.ac.kr}.
 * {@code student.kyungnam.ac.kr}처럼 하위 도메인이 붙어 있으면 빼고 {@code kyungnam1@kyungnam.ac.kr}로 만든다.
 * 닉네임은 {@code 학교이름1}, {@code 학교이름2} …이고, 닉네임 규칙(최대 12자)을 넘으면 학교 이름 뒤를 잘라 맞춘다.
 * 학교는 숨김 학교를 빼고 학과와 도메인이 모두 있는 곳만 ID 순으로 고른다.
 *
 * <ul>
 *   <li>꺼져 있거나 비밀번호가 없거나 개수가 0이면 만들지 않는다. 기본은 꺼져 있다.</li>
 *   <li>같은 이메일의 계정이 있으면 그 번호는 건너뛴다. 기존 계정은 바꾸지 않는다.</li>
 *   <li>닉네임을 다른 회원이 쓰고 있으면 그 번호만 건너뛴다.</li>
 *   <li>비밀번호가 규칙에 맞지 않으면 설정 오류라 시작에 실패한다.</li>
 *   <li>서버 여러 대가 동시에 만들면 {@code uk_users_email_hash}가 하나만 남긴다. 진 쪽은 이미 만든 것으로 본다.</li>
 * </ul>
 */
@Slf4j
@Component
@RequiredArgsConstructor
@EnableConfigurationProperties(PerfAccountProperties.class)
public class PerfAccountInitializer implements ApplicationRunner {

    private final PerfAccountProperties properties;
    private final UserRepository userRepository;
    private final UniversityRepository universityRepository;
    private final DepartmentRepository departmentRepository;
    private final UniDomainRepository uniDomainRepository;
    private final EmailHasher emailHasher;
    private final PasswordEncoder passwordEncoder;
    private final Validator validator;
    private final Clock clock;

    @Override
    public void run(ApplicationArguments args) {
        createIfAbsent();
    }

    private static final int NICKNAME_MAX_LENGTH = 12;

    /**
     * 학교 부분 + 번호 @ 학교 부분 + 공통 접미사. 학교 부분 앞의 하위 도메인은 뺀다. k6 스크립트(perf/lib/auth.js)와 같은 규칙.
     * {@code catholic.ac.kr} → {@code catholic1@catholic.ac.kr}, {@code student.kyungnam.ac.kr} → {@code kyungnam1@kyungnam.ac.kr},
     * {@code kiu.kr} → {@code kiu1@kiu.kr}
     */
    static String email(String domain, int accountIndex) {
        String[] labels = domain.split("\\.");
        int suffixLength = domain.endsWith(".ac.kr") ? 2 : 1;
        int schoolAt = Math.max(0, labels.length - suffixLength - 1);
        String school = labels[schoolAt];
        String host = String.join(".", Arrays.copyOfRange(labels, schoolAt, labels.length));
        return school + accountIndex + "@" + host;
    }

    /** 학교이름 + 번호. 닉네임 규칙(최대 12자)을 넘으면 학교 이름 뒤를 잘라 번호를 붙인다 */
    static String nickname(String universityName, int accountIndex) {
        String number = String.valueOf(accountIndex);
        String name = universityName.strip();
        int maxNameLength = NICKNAME_MAX_LENGTH - number.length();
        if (name.length() > maxNameLength) {
            name = name.substring(0, maxNameLength).strip();
        }
        return name + number;
    }

    /** @return 이번에 만든 계정 수 */
    public int createIfAbsent() {
        if (!properties.enabled()) {
            return 0;
        }
        if (!properties.hasPassword()) {
            log.warn("[PerfAccount] DEV_ACCOUNT_PASSWORD가 없어 부하 테스트 계정을 만들지 않습니다");
            return 0;
        }
        if (properties.universities() == 0 || properties.perUniversity() == 0) {
            return 0;
        }
        if (!validator.validate(new PasswordRule(properties.password())).isEmpty()) {
            throw new IllegalStateException(
                    "DEV_ACCOUNT_PASSWORD가 비밀번호 규칙(8~64자, 공백 없는 ASCII, 영문·숫자·특수문자 포함)에 맞지 않습니다");
        }

        List<Target> targets = pickUniversities();
        if (targets.size() < properties.universities()) {
            log.warn("[PerfAccount] 학과와 도메인이 있는 공개 학교가 {}곳뿐이라 {}곳 대신 {}곳에만 만듭니다",
                    targets.size(), properties.universities(), targets.size());
        }

        String encodedPassword = null;
        int created = 0;
        for (Target target : targets) {
            for (int n = 1; n <= properties.perUniversity(); n++) {
                String email = EmailHasher.normalize(email(target.domain(), n));
                String emailHash = emailHasher.hash(email);
                if (userRepository.existsByEmailHashAndDeletedAtIsNull(emailHash)) {
                    continue;
                }
                String nickname = nickname(target.universityName(), n);
                if (userRepository.existsActiveNicknameIgnoreCase(nickname)) {
                    log.warn("[PerfAccount] 닉네임 {}을(를) 다른 회원이 써서 이 계정은 만들지 않습니다", nickname);
                    continue;
                }
                if (encodedPassword == null) {
                    encodedPassword = passwordEncoder.encode(properties.password());
                }
                try {
                    userRepository.saveAndFlush(User.create(target.universityId(), target.departmentId(), nickname,
                            email, emailHash, encodedPassword, OffsetDateTime.now(clock), Role.USER));
                    created++;
                } catch (DataIntegrityViolationException e) {
                    if (!userRepository.existsByEmailHashAndDeletedAtIsNull(emailHash)) {
                        throw e;
                    }
                    // 다른 서버가 같은 번호를 먼저 만들었다
                }
            }
        }
        log.info("[PerfAccount] 부하 테스트 계정 {}개를 만들었습니다 (학교 {}곳 × {}개)",
                created, targets.size(), properties.perUniversity());
        return created;
    }

    /** 숨김 학교를 빼고 ID 순으로, 학과와 도메인이 있는 학교만 {@code universities}곳 고른다. 학과는 이름순 첫 번째, 도메인은 먼저 넣은 것 */
    private List<Target> pickUniversities() {
        List<Target> targets = new ArrayList<>();
        for (University university : universityRepository.findByHiddenFalseOrderByIdAsc()) {
            if (targets.size() == properties.universities()) {
                break;
            }
            List<Department> departments = departmentRepository.findByUniversity_IdOrderByNameAsc(university.getId());
            if (departments.isEmpty()) {
                continue;
            }
            List<UniDomain> domains = uniDomainRepository.findByUniversityIdOrderByIdAsc(university.getId());
            if (domains.isEmpty()) {
                continue;
            }
            targets.add(new Target(university.getId(), university.getName(), departments.getFirst().getId(),
                    domains.getFirst().getDomain()));
        }
        return targets;
    }

    private record Target(Long universityId, String universityName, Long departmentId, String domain) {
    }

    /** 회원가입과 같은 비밀번호 규칙({@link Password})으로 검사한다 */
    private record PasswordRule(@Password String password) {
    }
}
