-- V21에서 이전한 기존 좌표를 확인한 뒤 university의 좌표 컬럼을 제거한다.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM university u
        WHERE u.library_lat IS NOT NULL AND u.library_lng IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM library l
              WHERE l.university_id = u.id
                AND l.latitude = u.library_lat AND l.longitude = u.library_lng
          )
    ) THEN
        RAISE EXCEPTION '기존 도서관 좌표 이전 누락: 컬럼 제거 중단';
    END IF;
END;
$$;

ALTER TABLE university
    DROP COLUMN library_lat,
    DROP COLUMN library_lng;
