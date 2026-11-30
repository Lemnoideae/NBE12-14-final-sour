package com.back.nbe1214finalsour.domain.item.image;

import com.back.nbe1214finalsour.global.exception.BusinessException;
import com.back.nbe1214finalsour.global.exception.ErrorCode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Random;
import java.util.zip.CRC32;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * 로고 이미지 압축: 1MB 이상이면 500KB 이하로, 투명도가 없으면 JPEG·있으면 PNG로 줄인다.
 *
 * <p>입력 이미지는 테스트에서 직접 그린다. 압축이 잘 안 되도록 노이즈를 넣고, 시드를 고정해 매번 같은 파일을 만든다.
 */
class LogoImageCompressorTest {

    private final LogoImageCompressor compressor = new LogoImageCompressor();

    @Test
    @DisplayName("1MB 미만이면 디코딩하지 않고 원본 바이트와 형식을 그대로 돌려준다")
    void underThreshold_returnsOriginal() {
        // given: 이미지로 읽을 수 없는 바이트라도 1MB 미만이면 손대지 않는다
        byte[] content = new byte[(int) LogoImageCompressor.COMPRESS_THRESHOLD_BYTES - 1];
        content[0] = 7;

        // when
        LogoImage result = compressor.compress(file(content), ImageType.WEBP);

        // then
        assertThat(result.bytes()).isEqualTo(content);
        assertThat(result.type()).isEqualTo(ImageType.WEBP);
    }

    @Test
    @DisplayName("투명도가 없는 1MB 이상 JPEG은 500KB 이하 JPEG으로, 긴 변 1024px로 비율을 지켜 줄인다")
    void largeJpeg_compressedToJpegWithin500Kb() throws IOException {
        // given: 3000×1500 노이즈 사진
        byte[] original = jpeg(noise(3000, 1500, BufferedImage.TYPE_INT_RGB), 0.95f);
        assertThat(original.length).isGreaterThanOrEqualTo((int) LogoImageCompressor.COMPRESS_THRESHOLD_BYTES);

        // when
        LogoImage result = compressor.compress(file(original), ImageType.JPEG);

        // then
        assertThat(result.type()).isEqualTo(ImageType.JPEG);
        assertThat(result.bytes().length).isLessThanOrEqualTo((int) LogoImageCompressor.TARGET_SIZE_BYTES);
        assertThat(ImageType.detect(result.bytes())).contains(ImageType.JPEG);
        BufferedImage decoded = decode(result.bytes());
        assertThat(decoded.getWidth()).isEqualTo(1024);
        assertThat(decoded.getHeight()).isEqualTo(512);
    }

    @Test
    @DisplayName("투명도가 없는 1MB 이상 PNG는 JPEG으로 바뀐다 (형식이 바뀌어도 바뀐 형식을 돌려준다)")
    void largeOpaquePng_compressedToJpeg() throws IOException {
        // given
        byte[] original = png(noise(1500, 1500, BufferedImage.TYPE_INT_RGB));
        assertThat(original.length).isGreaterThanOrEqualTo((int) LogoImageCompressor.COMPRESS_THRESHOLD_BYTES);

        // when
        LogoImage result = compressor.compress(file(original), ImageType.PNG);

        // then
        assertThat(result.type()).isEqualTo(ImageType.JPEG);
        assertThat(result.bytes().length).isLessThanOrEqualTo((int) LogoImageCompressor.TARGET_SIZE_BYTES);
        assertThat(ImageType.detect(result.bytes())).contains(ImageType.JPEG);
    }

    @Test
    @DisplayName("투명도가 있는 1MB 이상 PNG는 투명도를 지킨 채 500KB 이하 PNG로 줄인다")
    void largeTransparentPng_staysPngWithAlpha() throws IOException {
        // given: 왼쪽 절반은 완전히 투명, 오른쪽 절반은 불투명한 노이즈
        BufferedImage image = noise(2400, 2400, BufferedImage.TYPE_INT_ARGB);
        for (int y = 0; y < image.getHeight(); y++) {
            for (int x = 0; x < image.getWidth(); x++) {
                image.setRGB(x, y, x < image.getWidth() / 2 ? 0x00000000 : image.getRGB(x, y) | 0xFF000000);
            }
        }
        byte[] original = png(image);
        assertThat(original.length).isGreaterThanOrEqualTo((int) LogoImageCompressor.COMPRESS_THRESHOLD_BYTES);

        // when
        LogoImage result = compressor.compress(file(original), ImageType.PNG);

        // then
        assertThat(result.type()).isEqualTo(ImageType.PNG);
        assertThat(result.bytes().length).isLessThanOrEqualTo((int) LogoImageCompressor.TARGET_SIZE_BYTES);
        BufferedImage decoded = decode(result.bytes());
        assertThat(decoded.getWidth()).isLessThanOrEqualTo(1024);
        assertThat(decoded.getColorModel().hasAlpha()).isTrue();
        // 투명한 쪽은 투명하게(검게 칠해지지 않음), 불투명한 쪽은 불투명하게 남는다
        int y = decoded.getHeight() / 2;
        assertThat(decoded.getRGB(decoded.getWidth() / 8, y) >>> 24).isZero();
        assertThat(decoded.getRGB(decoded.getWidth() * 7 / 8, y) >>> 24).isEqualTo(0xFF);
    }

    @Test
    @DisplayName("해상도를 끝까지 낮춰도 500KB를 넘으면 ITEM_LOGO_IMAGE_COMPRESS_FAILED")
    void incompressiblePng_failsToCompress() throws IOException {
        // given: 384×384(가장 작은 단계라 줄이지 않음)에 픽셀마다 색·투명도가 제각각이라 다시 인코딩해도 500KB를 넘는다.
        // 크게 그려서 줄이면 픽셀이 평균 나며 압축이 잘 되므로, 작은 이미지 뒤에 바이트를 덧붙여 1MB를 넘긴다
        // (PNG 리더는 IEND 뒤를 읽지 않는다)
        byte[] original = Arrays.copyOf(png(noise(384, 384, BufferedImage.TYPE_INT_ARGB)),
                (int) LogoImageCompressor.COMPRESS_THRESHOLD_BYTES);

        // when & then
        assertThatThrownBy(() -> compressor.compress(file(original), ImageType.PNG))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.ITEM_LOGO_IMAGE_COMPRESS_FAILED);
    }

    @Test
    @DisplayName("헤더의 해상도가 픽셀 한도를 넘으면 디코딩하지 않고 ITEM_LOGO_IMAGE_DIMENSION_TOO_LARGE")
    void tooManyPixels_rejectedBeforeDecoding() {
        // given: 헤더만 10000×5000(5천만 픽셀)이라고 적힌 1MB 파일. 실제 픽셀 데이터는 없다
        byte[] content = Arrays.copyOf(pngHeader(10_000, 5_000), (int) LogoImageCompressor.COMPRESS_THRESHOLD_BYTES);

        // when & then
        assertThatThrownBy(() -> compressor.compress(file(content), ImageType.PNG))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.ITEM_LOGO_IMAGE_DIMENSION_TOO_LARGE);
    }

    @Test
    @DisplayName("가로·세로를 곱하면 int 범위를 넘는 해상도도 픽셀 한도로 막는다")
    void pixelCountBeyondIntRange_rejected() {
        // given: 50000×50000 = 25억 (int로 곱하면 음수가 되어 한도를 통과해 버린다)
        byte[] content = Arrays.copyOf(pngHeader(50_000, 50_000), (int) LogoImageCompressor.COMPRESS_THRESHOLD_BYTES);

        // when & then
        assertThatThrownBy(() -> compressor.compress(file(content), ImageType.PNG))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.ITEM_LOGO_IMAGE_DIMENSION_TOO_LARGE);
    }

    @Test
    @DisplayName("앞부분만 PNG이고 내용이 깨진 1MB 이상 파일은 ITEM_LOGO_IMAGE_INVALID_TYPE")
    void corruptedImage_isInvalidType() {
        // given: PNG 시그니처 뒤가 모두 0
        byte[] signature = {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A};
        byte[] content = Arrays.copyOf(signature, (int) LogoImageCompressor.COMPRESS_THRESHOLD_BYTES);

        // when & then
        assertThatThrownBy(() -> compressor.compress(file(content), ImageType.PNG))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.ITEM_LOGO_IMAGE_INVALID_TYPE);
    }

    private static MockMultipartFile file(byte[] content) {
        return new MockMultipartFile("logoImage", "logo", "application/octet-stream", content);
    }

    // 픽셀마다 무작위 색(ARGB면 투명도도 무작위). 시드 고정
    private static BufferedImage noise(int width, int height, int imageType) {
        BufferedImage image = new BufferedImage(width, height, imageType);
        Random random = new Random(42);
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                image.setRGB(x, y, random.nextInt());
            }
        }
        return image;
    }

    private static byte[] png(BufferedImage image) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    private static byte[] jpeg(BufferedImage image, float quality) throws IOException {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        ImageWriteParam param = writer.getDefaultWriteParam();
        param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
        param.setCompressionQuality(quality);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ImageOutputStream ios = ImageIO.createImageOutputStream(out)) {
            writer.setOutput(ios);
            writer.write(null, new IIOImage(image, null, null), param);
        } finally {
            writer.dispose();
        }
        return out.toByteArray();
    }

    private static BufferedImage decode(byte[] bytes) throws IOException {
        return ImageIO.read(new ByteArrayInputStream(bytes));
    }

    // PNG 시그니처 + 가로·세로만 적힌 IHDR 청크 (CRC까지 올바르게)
    private static byte[] pngHeader(int width, int height) {
        ByteBuffer ihdr = ByteBuffer.allocate(17)
                .put("IHDR".getBytes(StandardCharsets.US_ASCII))
                .putInt(width)
                .putInt(height)
                .put((byte) 8)    // 비트 깊이
                .put((byte) 2)    // RGB
                .put((byte) 0)    // 압축
                .put((byte) 0)    // 필터
                .put((byte) 0);   // 인터레이스 없음
        CRC32 crc = new CRC32();
        crc.update(ihdr.array());
        return ByteBuffer.allocate(8 + 4 + 17 + 4)
                .put(new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A})
                .putInt(13)
                .put(ihdr.array())
                .putInt((int) crc.getValue())
                .array();
    }
}
