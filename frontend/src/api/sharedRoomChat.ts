import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ApiClient } from './client';
import { universityRoom } from './chat';
import type { ChatConnectionFactory } from './chatConnection';
import { createRoomChat, type RoomChat } from './roomChat';

interface Entry { chat: RoomChat; refs: number; dispose: () => void }
const clients = new WeakMap<ApiClient, Map<string, Entry>>();

/** A stopped room is removed immediately; neither messages nor callbacks cross a session boundary. */
export function acquireUniversityChat(api: ApiClient, userId: number, universityId: number, connect?: ChatConnectionFactory) {
  if (!api.session.getAccessToken()) throw new Error('로그인한 사용자만 채팅에 연결할 수 있습니다.');
  let rooms = clients.get(api);
  if (!rooms) { rooms = new Map(); clients.set(api, rooms); }
  const key = `${userId}:${universityId}`;
  let entry = rooms.get(key);
  if (!entry) {
    const chat = createRoomChat(api, universityRoom(universityId), connect);
    const currentRooms = rooms;
    let unsubscribe = () => {};
    const created: Entry = { chat, refs: 0, dispose: () => {
      if (currentRooms.get(key) !== created) return;
      currentRooms.delete(key);
      unsubscribe();
      chat.stop();
    } };
    entry = created;
    rooms.set(key, entry);
    unsubscribe = api.session.subscribe(() => { if (!api.session.getAccessToken()) created.dispose(); });
    chat.start();
  }
  const held = entry;
  held.refs++;
  let released = false;
  return { chat: held.chat, release() {
    if (released) return;
    released = true;
    held.refs--;
    if (held.refs === 0) held.dispose();
  } };
}

/** Acquire only in an effect so abandoned renders never open a socket. */
export function useSharedUniversityChat(api: ApiClient, userId: number | null, universityId: number | null, connect?: ChatConnectionFactory) {
  const epoch = useRef(0);
  const subscribe = useCallback((notify: () => void) => api.session.subscribe(() => {
    if (!api.session.getAccessToken()) epoch.current++;
    notify();
  }), [api]);
  const generation = useSyncExternalStore(subscribe, () => epoch.current, () => epoch.current);
  const [held, setHeld] = useState<{ api: ApiClient; userId: number; universityId: number; generation: number; connect?: ChatConnectionFactory; chat: RoomChat } | null>(null);
  useEffect(() => {
    if (userId === null || universityId === null || !api.session.getAccessToken()) return;
    const lease = acquireUniversityChat(api, userId, universityId, connect);
    setHeld({ api, userId, universityId, generation, connect, chat: lease.chat });
    return lease.release;
  }, [api, userId, universityId, connect, generation]);
  return held?.api === api && held.userId === userId && held.universityId === universityId && held.generation === generation && held.connect === connect ? held.chat : null;
}
