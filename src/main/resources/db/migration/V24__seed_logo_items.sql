-- 로고 변경권 시드
-- 크레딧으로 사고 영구 적용된다 (마지막에 산 로고 기준). 지속시간·배율은 물약에만 있어서 NULL (V5, V7 제약)
-- 로고 변경권은 종류별로 하나만 존재한다 (V5 uk_item_logo_type)
-- 기존 마이그레이션은 수정하지 않는다 (위키: Flyway 마이그레이션 규칙)

-- id는 IDENTITY에 맡긴다. 직접 넣으면 시퀀스가 안 올라가 id 없이 넣는 이후 INSERT가 PK 충돌한다
INSERT INTO item (name, content, type, pay_type, price, duration, multiplier)
VALUES
    ('학교 로고 변경권', '우리 학교 로고 변경', 'LOGO_UNIVERSITY', 'CREDIT', 3900, NULL, NULL),
    ('학과 로고 변경권', '우리 학과 로고 변경', 'LOGO_DEPARTMENT', 'CREDIT', 2900, NULL, NULL),
    ('개인 로고 변경권', '내 프로필 로고 변경', 'LOGO_PROFILE', 'CREDIT', 1900, NULL, NULL)
;