-- 가격은 충전 금액(2,500 / 5,000 / 10,000)과 같게 맞춰, 한 번 충전으로 한 개를 살 수 있게 한다
-- id는 IDENTITY에 맡긴다. 직접 넣으면 시퀀스가 안 올라가 id 없이 넣는 이후 INSERT가 PK 충돌한다
INSERT INTO item (name, content, type, pay_type, price, duration, multiplier)
VALUES
    ('학교 로고 변경권', '우리 학교 로고 변경', 'LOGO_UNIVERSITY', 'CREDIT', 10000, NULL, NULL),
    ('학과 로고 변경권', '우리 학과 로고 변경', 'LOGO_DEPARTMENT', 'CREDIT', 5000, NULL, NULL),
    ('개인 로고 변경권', '내 프로필 로고 변경', 'LOGO_PROFILE', 'CREDIT', 2500, NULL, NULL)
;