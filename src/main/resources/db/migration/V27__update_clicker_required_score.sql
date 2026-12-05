-- 클리커 레벨업 요구 기여도를 100배로 올린다 (클릭 세기는 V18의 레벨 × 10 그대로)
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
