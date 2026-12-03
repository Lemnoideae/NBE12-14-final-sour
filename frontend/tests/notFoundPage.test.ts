import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

// Vercel은 없는 주소에 빌드 결과 맨 위의 404.html을 보여 준다. Vite는 public/을 dist/ 맨 위로 그대로 복사한다
test('없는 주소로 404 페이지를 열면 길 잃음 안내와 요청한 주소, 내 캠퍼스로 돌아가는 링크를 보여 준다', () => {
  // given
  const html = readFileSync(new URL('../public/404.html', import.meta.url), 'utf8');

  // when
  const dom = new JSDOM(html, { url: 'https://devcproject.cloud/campus/unknown', runScripts: 'dangerously' });

  // then
  const doc = dom.window.document;
  assert.equal(doc.querySelector('h1')?.textContent, '캠퍼스에서 길을 잃었어요');
  const home = [...doc.querySelectorAll('a')].find((link) => link.textContent === '내 캠퍼스로 돌아가기');
  assert.equal(home?.getAttribute('href'), '/');
  assert.equal(doc.getElementById('requested-path')?.textContent, '/campus/unknown');
  dom.window.close();
});
