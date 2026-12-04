import { useSyncExternalStore } from 'react';
import { useApiClient, useAuthSession } from '../api/ApiProvider';
import type { ChatConnectionFactory } from '../api/chatConnection';
import { useSharedUniversityChat } from '../api/sharedRoomChat';
import { useMyInfo } from '../api/users';
import { ChatPreviewBar } from './ChatPreviewBar';

const subscribeVisibility = (listener: () => void) => {
  document.addEventListener('visibilitychange', listener);
  return () => document.removeEventListener('visibilitychange', listener);
};
const isVisible = () => document.visibilityState === 'visible';

export function ApiCampusChatPreview({ active, onClick, connectionFactory }: { active: boolean; onClick: () => void; connectionFactory?: ChatConnectionFactory }) {
  const signedIn = useAuthSession().status === 'signed-in';
  const me = useMyInfo();
  const visible = useSyncExternalStore(subscribeVisibility, isVisible, () => false);
  if (!active || !visible || !signedIn || !me.data || me.isError) return <ChatPreviewBar latestSender="교내 채팅" latestMessage="열어서 대화하기" unreadCount={0} onClick={onClick} />;
  return <ActivePreview userId={me.data.id} universityId={me.data.university.id} onClick={onClick} connectionFactory={connectionFactory} />;
}

function ActivePreview({ userId, universityId, onClick, connectionFactory }: { userId: number; universityId: number; onClick: () => void; connectionFactory?: ChatConnectionFactory }) {
  const client = useApiClient();
  const chat = useSharedUniversityChat(client, userId, universityId, connectionFactory);
  return chat ? <LivePreview chat={chat} onClick={onClick} /> : <ChatPreviewBar latestSender="교내 채팅" latestMessage="열어서 대화하기" unreadCount={0} onClick={onClick} />;
}

function LivePreview({ chat, onClick }: { chat: NonNullable<ReturnType<typeof useSharedUniversityChat>>; onClick: () => void }) {
  const state = useSyncExternalStore(chat.subscribe, chat.getSnapshot, chat.getSnapshot);
  // Retain already received messages during reconnect; never expose uninitialized history.
  const latest = state.initialized ? state.messages.at(-1) : undefined;
  return <ChatPreviewBar latestSender={latest?.nickname ?? '교내 채팅'}
    latestMessage={latest ? latest.content.replace(/\s*\n\s*/gu, ' ') : '열어서 대화하기'} unreadCount={0} onClick={onClick} />;
}
