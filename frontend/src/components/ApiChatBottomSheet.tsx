import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type SubmitEvent } from 'react';
import { ArrowLeftRight, ChevronDown, Plus, RefreshCw, School, Search, Send, ShieldAlert, UsersRound } from 'lucide-react';
import { useApiClient, useAuthSession } from '../api/ApiProvider';
import { useMyAlliance } from '../api/alliances';
import { allianceRoom, type ChatMessage, type ChatRoom } from '../api/chat';
import type { ChatConnectionFactory } from '../api/chatConnection';
import { createRoomChat, type RoomChat } from '../api/roomChat';
import { useSharedUniversityChat } from '../api/sharedRoomChat';
import { errorMessage } from '../api/errors';
import { useMyInfo, type MyInfo } from '../api/users';
import { useChatScroll } from '../hooks/useChatScroll';
import type { AllianceEntry } from './ApiAllianceScreenPhone';
import { ImageFallback } from './SharedImage';
import { StudentProfileDialog } from './StudentProfileDialog';

const BUTTON = 'pixel-plaque min-h-11 min-w-11 px-2 text-xs font-bold cursor-pointer disabled:opacity-50';
const button = (color = 'plaque-parchment') => `${BUTTON} ${color}`;
const action = (color = 'plaque-parchment') => `${button(color)} inline-flex items-center gap-1`;
const SYMBOL = 'size-4 shrink-0';
const CHANNELS = { school: { label: '교내 채팅', Icon: School }, union: { label: '연합 채팅', Icon: UsersRound } };
const SWITCH_LABEL = { school: '교내 채널', union: '연합 채널' };
type OpenAlliance = (entry: AllianceEntry) => void;
const time = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' });
const CONNECTION_TEXT = { connecting: '채팅에 연결하는 중이에요.', connected: '', reconnecting: '연결이 끊겨 다시 연결하는 중이에요.', blocked: '자동 연결을 멈췄어요. 오류를 확인하고 다시 연결해 주세요.' };

interface ApiChatProps {
  onClose?: () => void;
  onGoToLogin?: () => void;
  onOpenAlliance: OpenAlliance;
  connectionFactory?: ChatConnectionFactory;
  embedded?: boolean;
}
/** Only the live API entry mounts this component. Mock comparison screens keep their original sheet. */
export function ApiChatBottomSheet({ onClose, onGoToLogin, onOpenAlliance, connectionFactory, embedded = false }: ApiChatProps) {
  const signedIn = useAuthSession().status === 'signed-in';
  const me = useMyInfo();
  const [channel, setChannel] = useState<keyof typeof CHANNELS>('school');
  const [allianceName, setAllianceName] = useState<string | null>(null);
  // The alliance socket opens on the first visit to the channel and then stays, like the school room, until the sheet closes.
  const [unionOpened, setUnionOpened] = useState(false);
  const otherChannel = channel === 'school' ? 'union' : 'school';
  const { label, Icon } = CHANNELS[channel];
  const prefix = signedIn && me.data ? (channel === 'school' ? me.data.university.name : allianceName) : null;
  return <div className="w-full h-full bg-[#fdf5df] border-t-4 border-[#261608] flex flex-col overflow-hidden font-pixel text-[#261608]">
    <header className="bg-[#faecc7] border-b-2 border-[#261608] p-2 flex flex-wrap items-center gap-1 shrink-0">
      <h2 aria-live="polite" aria-label={prefix ? `${prefix} · ${label}` : label} className="min-w-0 flex-1 basis-32 text-sm font-black flex items-center gap-1">
        <Icon className={SYMBOL} aria-hidden="true" />
        {prefix ? <span className="min-w-0 flex items-center">
          <span className="min-w-0 truncate">{prefix}</span>
          <span className="shrink-0 whitespace-pre">{` · ${label}`}</span>
        </span> : <span className="whitespace-nowrap">{label}</span>}
      </h2>
      <div className="ml-auto shrink-0 flex flex-wrap items-center justify-end gap-1">
        <div className="flex flex-wrap justify-end gap-1">
          <button type="button" aria-label={`${SWITCH_LABEL[otherChannel]}로 전환`} onClick={() => {
            setChannel(otherChannel);
            if (otherChannel === 'union') setUnionOpened(true);
          }} className={action('plaque-yellow')}><ArrowLeftRight className={SYMBOL} aria-hidden="true" />{SWITCH_LABEL[otherChannel]}</button>
        </div>
        {!embedded && <button type="button" aria-label="채팅창 닫기" onClick={onClose} className={`${button()} ml-1 grid place-items-center`}>
          <ChevronDown className={SYMBOL} aria-hidden="true" />
        </button>}
      </div>
    </header>
    {!signedIn ? <div role="status" className="p-3 text-sm">
      <p>채팅을 이용하려면 로그인해 주세요.</p>
      {onGoToLogin && <button type="button" className={button()} onClick={onGoToLogin}>로그인</button>}
    </div> : !me.data ? <div className="p-3 text-sm">
      {me.isError ? <><p role="alert">{errorMessage(me.error)}</p><button type="button" className={button()} onClick={() => void me.refetch()}>내 정보 다시 불러오기</button></> : <p role="status">내 학교 정보를 확인하는 중이에요.</p>}
    </div> : <>
      <div hidden={channel !== 'school'} className="flex flex-col flex-1 min-h-0">
        <SchoolChatRoom key={`${me.data.id}:${me.data.university.id}`} me={me.data}
          visible={channel === 'school'} connectionFactory={connectionFactory} />
      </div>
      {unionOpened && <div hidden={channel !== 'union'} className="flex flex-col flex-1 min-h-0">
        <AllianceChat key={me.data.id} me={me.data} visible={channel === 'union'} connectionFactory={connectionFactory}
          onOpenAlliance={onOpenAlliance} onAllianceChange={setAllianceName} />
      </div>}
    </>}
  </div>;
}

interface RoomProps { me: MyInfo; visible: boolean; connectionFactory?: ChatConnectionFactory }

/** The room follows GET /alliances/me: no alliance, no socket. A changed alliance remounts a fresh room. */
function AllianceChat({ me, visible, connectionFactory, onOpenAlliance, onAllianceChange }: RoomProps & { onOpenAlliance: OpenAlliance; onAllianceChange: (name: string | null) => void }) {
  const alliance = useMyAlliance(me.id, { visible });
  const currentName = !alliance.isPending && !alliance.isError && alliance.data ? alliance.data.name : null;
  useEffect(() => { onAllianceChange(currentName); }, [currentName, onAllianceChange]);
  useEffect(() => () => onAllianceChange(null), [onAllianceChange]);
  const { refetch } = alliance;
  const wasVisible = useRef(visible);
  useEffect(() => {
    if (visible && !wasVisible.current) void refetch({ cancelRefetch: false });
    wasVisible.current = visible;
  }, [visible, refetch]);
  const recheck = <button type="button" className={action()} disabled={alliance.isFetching} onClick={() => void alliance.refetch()}>
    <RefreshCw className={SYMBOL} aria-hidden="true" />연합 다시 확인
  </button>;
  if (alliance.isPending) return <p role="status" className="p-3 text-sm">우리 학교의 연합을 확인하는 중이에요.</p>;
  if (alliance.isError) return <div className="p-3 text-sm space-y-2 overflow-y-auto"><p role="alert">{errorMessage(alliance.error)}</p>{recheck}</div>;
  if (!alliance.data) return <div className="p-3 text-sm space-y-2 overflow-y-auto">
    <p role="status">우리 학교가 속한 연합이 없어요. 연합을 만들거나 가입이 승인되면 연합 채팅을 이용할 수 있어요.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={action('plaque-forest')} onClick={() => onOpenAlliance('create')}>
        <Plus className={SYMBOL} aria-hidden="true" />연합 만들기
      </button>
      <button type="button" className={action()} onClick={() => onOpenAlliance('search')}>
        <Search className={SYMBOL} aria-hidden="true" />가입할 연합 찾기
      </button>
      {recheck}
    </div>
  </div>;
  const { id, expiredAt } = alliance.data;
  return <ChatRoomPanel key={id} me={me} room={allianceRoom(id)} noticePrefix={`${time.format(new Date(expiredAt))}까지`}
    label="연합 메시지" showSchool visible={visible} connectionFactory={connectionFactory} />;
}

function SchoolChatRoom({ me, visible, connectionFactory }: RoomProps) {
  const client = useApiClient();
  const chat = useSharedUniversityChat(client, me.id, me.university.id, connectionFactory);
  return chat ? <RoomPanelView chat={chat} me={me} visible={visible} label="교내 메시지" /> : null;
}

function ChatRoomPanel({ me, room, noticePrefix, label, visible, connectionFactory, showSchool = false }: RoomProps & { room: ChatRoom; noticePrefix?: string; label: string; showSchool?: boolean }) {
  const client = useApiClient();
  const { kind, id: roomId } = room;
  const chat = useMemo(() => createRoomChat(client, { kind, id: roomId }, connectionFactory), [client, kind, roomId, connectionFactory]);
  useEffect(() => { chat.start(); return chat.stop; }, [chat]);
  return <RoomPanelView chat={chat} me={me} noticePrefix={noticePrefix} label={label} visible={visible} showSchool={showSchool} />;
}

function RoomPanelView({ chat, me, noticePrefix, label, visible, showSchool = false }: { chat: RoomChat; me: MyInfo; noticePrefix?: string; label: string; visible: boolean; showSchool?: boolean }) {
  const state = useSyncExternalStore(chat.subscribe, chat.getSnapshot, chat.getSnapshot);
  const [draft, setDraft] = useState('');
  const [selected, setSelected] = useState<{ userId: number; trigger: HTMLButtonElement } | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const scroll = useChatScroll(state.messages, visible,
    state.hasOlder && !state.syncing && !state.loadingOlder && !state.historyError, chat.loadOlder);
  const canSend = state.connection === 'connected' && state.initialized && !state.syncing;
  const length = Array.from(draft.trim()).length;
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (chat.send(draft)) setDraft('');
    else input.current?.focus();
  };
  const latest = state.messages.at(-1);
  return <>
    <div className="m-2 p-2 border-2 border-[#261608] bg-[#f5e6c4] text-[11px] shrink-0">
      <p className="flex gap-1 items-center"><ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />{noticePrefix ? `${noticePrefix} · ` : ''}욕설·비방은 서버가 가려요.</p>
      <p role="status" data-testid="chat-connection">{state.syncing ? '메시지 이력을 확인하는 중이에요.' : CONNECTION_TEXT[state.connection]}</p>
      {(state.connection === 'blocked' || state.connection === 'reconnecting') && <button type="button" className={button()} onClick={chat.reconnect}>다시 연결</button>}
    </div>
    {state.error && <p id={`${id}-error`} role="alert" className="px-3 pb-1 text-xs text-[#7f1d1d] break-words">{state.error}</p>}
    <div ref={scroll.list} onScroll={scroll.onScroll} role="log" aria-label={label} aria-live="off"
      data-testid="chat-history" className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2.5 py-2 [overflow-anchor:none]">
      {state.historyError && <div className="text-xs mb-2">
        <p role="alert">{state.historyError}</p>
        <button type="button" className={button()} disabled={state.syncing} onClick={() => void chat.refresh()}>이력 다시 확인</button>
      </div>}
      {state.hasOlder && <button ref={scroll.sentinel} type="button" className={`${button()} w-full mb-2`}
        disabled={state.loadingOlder || state.syncing || state.connection !== 'connected'} onClick={() => void chat.loadOlder()}>
        {state.loadingOlder ? '이전 메시지를 불러오는 중…' : '이전 메시지 20개 불러오기'}
      </button>}
      {state.initialized && state.messages.length === 0 && <p role="status" className="text-center text-xs my-4">아직 메시지가 없어요. 첫 대화를 시작해 보세요.</p>}
      <ol className="flex flex-col gap-2.5">
        {state.messages.map((message) => <li key={message.messageId} data-message-id={message.messageId} data-testid="chat-message"
          className={`flex items-start gap-1.5 ${message.userId === me.id ? 'flex-row-reverse' : ''}`}>
          {message.userId !== me.id && <ChatAvatar message={message} me={me} schoolOnly={showSchool} />}
          <div className={`flex min-w-0 flex-1 flex-col gap-0.5 ${message.userId === me.id ? 'items-end' : 'items-start'}`}>
            <div className="flex flex-wrap gap-1 text-[10px] text-[#8b5327]">
              <button type="button" aria-label={`${message.nickname} 학생 정보 보기`}
                className="font-bold underline decoration-dotted underline-offset-2 cursor-pointer"
                onClick={(event) => setSelected({ userId: message.userId, trigger: event.currentTarget })}>{message.nickname}</button>{showSchool && <span>({message.universityName})</span>}
              <time dateTime={message.createdAt}>{time.format(new Date(message.createdAt))}</time>
            </div>
            <p className={`max-w-[85%] min-w-0 border-2 border-[#261608] shadow-[2px_2px_0px_#261608] px-2.5 py-1.5 text-xs whitespace-pre-wrap [overflow-wrap:anywhere] ${message.userId === me.id ? 'bg-[#fef08a]' : 'bg-white'}`}>
              {message.content}
            </p>
          </div>
        </li>)}
      </ol>
    </div>
    {!scroll.atBottom && <button type="button" className={`${button()} self-center`} onClick={scroll.jumpToLatest}>최신 메시지로</button>}
    <p className="sr-only" aria-live="polite" aria-atomic="true">{latest ? `${latest.nickname}: ${latest.content}` : ''}</p>
    <form onSubmit={submit} aria-label="채팅 전송" className="bg-[#faecc7] border-t-2 border-[#261608] p-2 shrink-0">
      <div className="flex items-center gap-1.5">
        <label htmlFor={`${id}-draft`} className="sr-only">채팅 메시지</label>
        <textarea ref={input} id={`${id}-draft`} name="content" rows={1} value={draft} onChange={(event) => setDraft(event.target.value)}
          disabled={!canSend} aria-invalid={length > 200} aria-describedby={`${id}-help${state.error ? ` ${id}-error` : ''}`}
          placeholder="메시지 입력 (최대 200자)" className="flex-1 min-w-0 min-h-11 max-h-24 resize-none border-2 border-[#261608] p-2 text-base bg-white disabled:bg-stone-100"
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey) return;
            event.preventDefault();
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            event.currentTarget.form?.requestSubmit();
          }} />
        <button type="submit" disabled={!canSend || length < 1 || length > 200} className={`${button('plaque-yellow')} flex items-center gap-1`}>
          <Send className="w-3 h-3" aria-hidden="true" />전송
        </button>
      </div>
      <p id={`${id}-help`} className="text-[10px] mt-1">{length}/200자 · 1초에 1개 · Enter 전송, Shift+Enter 줄바꿈</p>
    </form>
    {selected && <StudentProfileDialog userId={selected.userId} trigger={selected.trigger} onClose={() => setSelected(null)} />}
  </>;
}

/**
 * The sender's picture beside a message. School chat: their own profile image, else the school logo (everyone there
 * is from my school, so mine stands in when the message has none). Alliance chat: always the sender's school logo.
 * Without any image the school's first letter is drawn. Decorative: the nickname is right next to it.
 */
function ChatAvatar({ message, me, schoolOnly }: { message: ChatMessage; me: MyInfo; schoolOnly: boolean }) {
  const schoolLogo = message.universityLogoUrl ?? (schoolOnly ? null : me.university.logoUrl);
  const url = (schoolOnly ? null : message.profileImageUrl) ?? schoolLogo;
  const kind = url && url === schoolLogo ? 'school' : url ? 'profile' : 'none';
  return <span aria-hidden="true" data-testid="chat-avatar" data-avatar={kind}
    className="grid size-7 shrink-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden border-2 border-[#261608] bg-[#0284c7] text-[11px] font-bold text-white">
    <ImageFallback url={url ?? undefined} name={message.universityName} className="size-full" />
  </span>;
}
