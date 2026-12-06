package com.back.nbe1214finalsour;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

/**
 * 로컬 Floci에 올린 로고 이미지가 컨테이너를 재시작해도 남는지 확인한다 (이슈 #350 조사 중 발견).
 * Floci 기본 저장 모드는 memory라서, 재시작하면 DB에 주소만 남고 이미지는 404가 된다.
 */
class ComposeFlociStorageTest {

    private static final Path COMPOSE = Path.of("compose.yaml");
    private static final String DATA_PATH = "/app/data";

    @Test
    @DisplayName("compose.yaml로 Floci를 띄우면 persistent 모드로 /app/data에 저장한다")
    void flociPersistsToDisk() throws IOException {
        // given
        Map<String, Object> floci = floci(compose());

        // when
        List<String> environment = stringList(floci.get("environment"));

        // then
        assertThat(environment)
                .withFailMessage("compose.yaml의 floci 환경 변수에 'FLOCI_STORAGE_MODE=persistent'가 없습니다. "
                        + "기본값 memory는 재시작하면 업로드한 로고를 지웁니다.")
                .contains("FLOCI_STORAGE_MODE=persistent", "FLOCI_STORAGE_PERSISTENT_PATH=" + DATA_PATH);
    }

    @Test
    @DisplayName("compose.yaml로 Floci를 띄우면 데이터를 이름 있는 볼륨에 둔다")
    void flociUsesNamedVolume() throws IOException {
        // given
        Map<String, Object> compose = compose();

        // when
        String mount = stringList(floci(compose).get("volumes")).stream()
                .filter(volume -> volume.endsWith(":" + DATA_PATH))
                .findFirst()
                .orElse("");
        String volumeName = mount.isEmpty() ? "" : mount.substring(0, mount.indexOf(':'));

        // then
        assertThat(volumeName)
                .withFailMessage("floci의 %s에 이름 있는 볼륨을 붙이세요 (예: 'floci-data:%s'). "
                        + "이름 없는 볼륨은 컨테이너를 다시 만들면 떨어져 나갑니다.", DATA_PATH, DATA_PATH)
                .matches("[a-z][a-z0-9_-]*");
        assertThat(compose.containsKey("volumes") && ((Map<?, ?>) compose.get("volumes")).containsKey(volumeName))
                .withFailMessage("최상위 volumes에 '%s'를 선언하세요.", volumeName)
                .isTrue();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> compose() throws IOException {
        try (Reader reader = Files.newBufferedReader(COMPOSE)) {
            return new Yaml().load(reader);
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> floci(Map<String, Object> compose) {
        return ((Map<String, Map<String, Object>>) compose.get("services")).get("floci");
    }

    @SuppressWarnings("unchecked")
    private static List<String> stringList(Object value) {
        return value == null ? List.of() : (List<String>) value;
    }
}
