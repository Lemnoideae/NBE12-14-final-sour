-- 기존 진행/종료 대결은 기여도 원본이 없으므로 NULL로 유지한다.
ALTER TABLE alliance_match
    ADD COLUMN a_university_1_contribution BIGINT CHECK (a_university_1_contribution >= 0),
    ADD COLUMN a_university_2_contribution BIGINT CHECK (a_university_2_contribution >= 0),
    ADD COLUMN b_university_1_contribution BIGINT CHECK (b_university_1_contribution >= 0),
    ADD COLUMN b_university_2_contribution BIGINT CHECK (b_university_2_contribution >= 0);
