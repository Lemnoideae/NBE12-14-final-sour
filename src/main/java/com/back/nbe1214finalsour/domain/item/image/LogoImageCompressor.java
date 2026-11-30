package com.back.nbe1214finalsour.domain.item.image;

import com.back.nbe1214finalsour.global.exception.BusinessException;
import com.back.nbe1214finalsour.global.exception.ErrorCode;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.*;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.*;
import java.util.Iterator;

@Component
public class LogoImageCompressor {

    static final long COMPRESS_THRESHOLD_BYTES = 1024L * 1024;
    static final long TARGET_SIZE_BYTES = 500L * 1024;
    static final long MAX_PIXELS = 40_000_000L;

    private static final int MAX_SIDE = 1024;
    private static final float[] JPEG_QUALITIES = {0.85f, 0.75f, 0.65f, 0.55f, 0.45f};
    private static final int[] PNG_SIDES = {1024, 768, 512, 384};

    public LogoImage compress(MultipartFile file, ImageType type) {

        byte[] original = readAll(file);
        // 1MB 미만이면 그대로 반환
        if (file.getSize() < COMPRESS_THRESHOLD_BYTES) {
            return new LogoImage(original, type);
        }

        BufferedImage image = decode(original);
        LogoImage compressed = image.getColorModel().hasAlpha() ? toPng(image) : toJpeg(image);

        if (compressed == null) {
            throw new BusinessException(ErrorCode.ITEM_LOGO_IMAGE_COMPRESS_FAILED);
        }
        return compressed;
    }

    private LogoImage toJpeg(BufferedImage image) {
        BufferedImage rgb = resize(image, MAX_SIDE, BufferedImage.TYPE_INT_RGB);
        for (float quality : JPEG_QUALITIES) {
            byte[] bytes = writeJpeg(rgb, quality);
            if (bytes.length <= TARGET_SIZE_BYTES) {
                return new LogoImage(bytes, ImageType.JPEG);
            }
        }
        return null;
    }

    private byte[] writeJpeg(BufferedImage image, float quality) {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        try {
            ImageWriteParam param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(quality);

            ByteArrayOutputStream out = new ByteArrayOutputStream();

            try (ImageOutputStream ios = ImageIO.createImageOutputStream(out)) {
                writer.setOutput(ios);
                writer.write(null, new IIOImage(image, null, null), param);
            }

            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("로고 이미지 압축 실패", e);
        } finally {
            writer.dispose();
        }
    }

    private LogoImage toPng(BufferedImage image) {
        for (int side : PNG_SIDES) {
            byte[] bytes = writePng(resize(image, side, BufferedImage.TYPE_INT_ARGB));
            if (bytes.length <= TARGET_SIZE_BYTES) {
                return new LogoImage(bytes, ImageType.PNG);
            }
        }
        return null;
    }

    private byte[] writePng(BufferedImage image) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try {
            ImageIO.write(image, "png", out);
        } catch (IOException e) {
            throw new UncheckedIOException("로고 이미지 압축 실패", e);
        }
        return out.toByteArray();
    }

    private BufferedImage resize(BufferedImage source, int maxSide, int imageType) {
        int width = source.getWidth();
        int height = source.getHeight();
        double scale = Math.min(1.0, (double) maxSide / Math.max(width, height));
        int targetWidth = Math.max(1, (int) Math.round(width * scale));
        int targetHeight = Math.max(1, (int) Math.round(height * scale));

        BufferedImage current = source;
        do {
            width = Math.max(targetWidth, width / 2);
            height = Math.max(targetHeight, height / 2);
            current = draw(current, width, height, imageType);
        } while (width != targetWidth || height != targetHeight);
        return current;
    }

    private BufferedImage draw(BufferedImage source, int width, int height, int imageType) {
        BufferedImage target = new BufferedImage(width, height, imageType);
        Graphics2D graphics = target.createGraphics();
        try {
            if (imageType == BufferedImage.TYPE_INT_RGB) {
                graphics.setColor(Color.WHITE);
                graphics.fillRect(0, 0, width, height);
            }
            graphics.setRenderingHint(
                    RenderingHints.KEY_INTERPOLATION,
                    RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            graphics.setRenderingHint(
                    RenderingHints.KEY_RENDERING,
                    RenderingHints.VALUE_RENDER_QUALITY);
            graphics.drawImage(source, 0, 0, width, height, null);
        } finally {
            graphics.dispose();
        }
        return target;
    }

    private BufferedImage decode(byte[] original) {
        try (ImageInputStream in = ImageIO.createImageInputStream(
                new ByteArrayInputStream(original)
        )) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) {
                throw new BusinessException(ErrorCode.ITEM_LOGO_IMAGE_INVALID_TYPE);
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(in, true, true);
                long width = reader.getWidth(0);
                long height = reader.getHeight(0);
                if (width * height > MAX_PIXELS) {
                    throw new BusinessException(ErrorCode.ITEM_LOGO_IMAGE_DIMENSION_TOO_LARGE);
                }
                int step = (int) Math.max(1, Math.max(width, height) / (MAX_SIDE * 2));

                ImageReadParam param = reader.getDefaultReadParam();
                param.setSourceSubsampling(step, step, 0, 0);
                return reader.read(0, param);
            } finally {
                reader.dispose();
            }
        } catch (IOException e) {
            throw new BusinessException(ErrorCode.ITEM_LOGO_IMAGE_INVALID_TYPE);
        }
    }

    private byte[] readAll(MultipartFile file) {
        try {
            return file.getBytes();
        } catch (IOException e) {
            throw new UncheckedIOException("로고 이미지를 읽지 못함.", e);
        }
    }
}
