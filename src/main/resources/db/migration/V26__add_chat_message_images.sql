-- 채팅 메시지에 보낸 시점의 작성자 프로필 이미지와 학교 로고를 남긴다 (닉네임·학교 이름과 같은 방식).
ALTER TABLE chat_message
    ADD COLUMN profile_image_url   VARCHAR(500),
    ADD COLUMN university_logo_url VARCHAR(500);

-- 기존 메시지는 보낸 시점 값을 알 수 없으므로 지금 값으로 채운다. 프로필이나 로고가 없으면 NULL로 남고, 화면은 학교 로고나 기본 배지로 대신한다.
-- 채팅은 보관 기간이 지나면 지워지므로(ChatRetentionScheduler) 대상 행 수가 작다.
UPDATE chat_message m
SET profile_image_url   = u.logo_url,
    university_logo_url = un.logo_url
FROM users u
         JOIN university un ON un.id = u.university_id
WHERE u.id = m.user_id;
