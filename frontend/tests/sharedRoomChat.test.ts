import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApiClient } from '../src/api/client';
import { acquireUniversityChat } from '../src/api/sharedRoomChat';
import type { ChatCallbacks, ChatConnectionFactory } from '../src/api/chatConnection';
import { message } from './helpers/chat';

test('교내방 참조를 공유하고 마지막 해제·로그아웃 후 새 방으로 연다', () => {
  const api = createApiClient(); api.session.signIn('token');
  const callbacks: ChatCallbacks[] = []; let stops = 0;
  const factory: ChatConnectionFactory = (_api, _room, events) => {
    callbacks.push(events); return { send: () => true, stop: () => { stops++; } };
  };
  const a = acquireUniversityChat(api, 5, 1, factory);
  const b = acquireUniversityChat(api, 5, 1, factory);
  assert.ok(a.chat === b.chat); assert.equal(callbacks.length, 1);
  callbacks[0].onMessage(message(1));
  a.release(); assert.equal(stops, 0);
  b.release(); b.release(); assert.equal(stops, 1);
  const c = acquireUniversityChat(api, 5, 1, factory);
  assert.ok(c.chat !== a.chat); assert.equal(c.chat.getSnapshot().messages.length, 0);
  const otherUser = acquireUniversityChat(api, 6, 1, factory);
  const otherSchool = acquireUniversityChat(api, 5, 2, factory);
  assert.ok(otherUser.chat !== c.chat); assert.ok(otherSchool.chat !== c.chat);
  api.session.signOut(); assert.equal(stops, 4);
  api.session.signIn('new token');
  const afterLogout = acquireUniversityChat(api, 5, 1, factory);
  assert.ok(afterLogout.chat !== c.chat); assert.equal(afterLogout.chat.getSnapshot().messages.length, 0);
  c.release(); otherUser.release(); otherSchool.release(); afterLogout.release();
  assert.equal(stops, 5);
});
