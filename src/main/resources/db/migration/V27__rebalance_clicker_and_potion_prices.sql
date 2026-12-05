-- 클리커 레벨업 요구 기여도는 100배, 물약 가격은 20배로 올린다 (클릭 세기는 V18의 레벨 × 10, 물약 배율·지속 시간은 V16 그대로)
-- V16이 넣은 값을 덮어쓴다. 기존 마이그레이션은 수정하지 않는다
-- 앱은 레벨표를 처음 읽을 때 메모리에 담아 두므로(ClickerService) 반영하려면 앱을 다시 띄운다
UPDATE clicker SET required_score = 60000 WHERE id = 2;
UPDATE clicker SET required_score = 240000 WHERE id = 3;
UPDATE clicker SET required_score = 600000 WHERE id = 4;
UPDATE clicker SET required_score = 1200000 WHERE id = 5;
UPDATE clicker SET required_score = 2500000 WHERE id = 6;
UPDATE clicker SET required_score = 4200000 WHERE id = 7;
UPDATE clicker SET required_score = 7000000 WHERE id = 8;
UPDATE clicker SET required_score = 9600000 WHERE id = 9;
UPDATE clicker SET required_score = 16200000 WHERE id = 10;

-- 물약 가격 (기여도). 이름은 UNIQUE(uk_item_name)
UPDATE item SET price = 5000 WHERE name = '아메리카노';
UPDATE item SET price = 30000 WHERE name = '에너지 드링크';
UPDATE item SET price = 100000 WHERE name = '밤샘 각성제';
