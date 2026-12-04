import test from 'node:test';
import assert from 'node:assert/strict';
import { placePopover } from '../src/components/Popover';

const rect = (top: number, height: number, left = 20, width = 300) =>
  ({ top, bottom: top + height, left, width, right: left + width, height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

test('팝오버는 버튼 위에 자리가 있으면 위로 뜬다', () => {
  const place = placePopover(rect(300, 200), rect(460, 44), 200, 800, 400);
  assert.equal(place.top, 460 - 8 - 200);
  assert.equal(place.left, 20);
  assert.equal(place.width, 300);
});

test('위에 자리가 모자라면 버튼 아래로 뜬다', () => {
  const place = placePopover(rect(60, 200), rect(120, 44), 200, 800, 400);
  assert.equal(place.top, 120 + 44 + 8);
});

test('위아래 모두 모자라면 더 넓은 쪽에 스크롤로 뜬다', () => {
  const place = placePopover(rect(100, 200), rect(250, 44), 400, 500, 400);
  // 위 234px, 아래 190px → 위쪽, 높이는 234px로 줄인다
  assert.equal(place.maxHeight, 234);
  assert.equal(place.top, 250 - 8 - 234);
});

test('반폭 카드에서도 팝오버는 읽을 수 있는 폭으로 카드 가운데에 맞추고 화면 안에 둔다', () => {
  // 왼쪽 카드(폭 150) → 폭 300, 화면 왼쪽 끝 8px에 붙는다
  const left = placePopover(rect(300, 200, 12, 150), rect(460, 44, 12, 150), 200, 800, 400);
  assert.equal(left.width, 300);
  assert.equal(left.left, 8);
  // 오른쪽 카드 → 화면 오른쪽 끝을 넘지 않는다
  const right = placePopover(rect(300, 200, 238, 150), rect(460, 44, 238, 150), 200, 800, 400);
  assert.equal(right.left, 400 - 8 - 300);
  // 화면이 좁으면 화면 폭에 맞춘다
  assert.equal(placePopover(rect(300, 200, 10, 140), rect(460, 44, 10, 140), 200, 800, 280).width, 264);
});
