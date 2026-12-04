import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { ALLIANCE_MAX_SCHOOLS, ALLIANCE_STATUS_LABEL, MATCH_STATUS_LABEL, type AllianceApplicationStatus } from '../api/alliances';
import { useAllianceApplications, useAllianceDirectory, useAllianceInvitations, useFilteredAllianceMatches, useAllianceSchools, useAllianceSchoolNames, type AllianceSummary, type ApplicationRow, type InvitationApprovalBlock, type InvitationRow, type MatchFilters, type MatchRow } from '../api/allianceLists';
import { errorMessage, isApiError } from '../api/errors';
import { LoadNotice } from './LoadNotice';
import { Popover, PopoverPanel } from './Popover';
import { ImageFallback } from './SharedImage';
import { SCHOOL_LOGO_ASSETS } from '../data/schoolLogos';
import type { SchoolId } from '../data/schoolIds';

/** Like the 대결 신청 상대 연합 ID field, a bit shorter (text stays 16px so iOS does not zoom in) */
export const SEARCH_INPUT = 'w-full min-h-9 border-2 border-[#261608] bg-white px-2 py-1 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#261608]';
const PANEL = 'rpg-box p-3 bg-[#fdf5df] border-2 border-[#261608] flex flex-col gap-2 text-xs';
const BUTTON = 'pixel-plaque plaque-wood min-h-11 px-3 py-2 text-xs font-bold disabled:opacity-50';
/** 가입 신청 행 오른쪽의 승인(✓)·거절(✕) 아이콘 버튼 (36px) */
const ICON_BUTTON = 'pixel-plaque plaque-wood grid size-9 shrink-0 place-items-center disabled:opacity-50';
const date = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' });
const applicationLabel: Record<AllianceApplicationStatus, string> = { PENDING: '승인 대기', ACCEPTED: '승인', REJECTED: '거절', LEFT: '소속 종료' };
const resultLabel = { WIN: '승리', LOSE: '패배', DRAW: '무승부' } as const;

interface Pages<T> {
  isPending: boolean; isError: boolean; isFetchNextPageError: boolean; isFetching: boolean; hasNextPage: boolean;
  error: unknown; data?: { pages: { items: T[] }[] };
  refetch: () => Promise<unknown>; fetchNextPage: () => Promise<unknown>;
}

const ROW = 'border-b border-[#b9a076] pb-2 break-words';

function PageRows<T extends { id: number }>({ name, query, empty, filter, row, itemClassName = ROW, listClassName = 'flex flex-col gap-2', step, shortMore = step !== undefined }: {
  name: string; query: Pages<T>; empty: string; filter?: (item: T) => boolean; row: (item: T) => ReactNode;
  /** Card lists draw their own frame instead of the row divider. */
  itemClassName?: string;
  listClassName?: string;
  /** Show this many at first and this many more per 더 보기, fetching the next page only when the loaded rows run out */
  step?: number;
  /** A short centred "더 보기" (the list name stays in its accessible name); on by default with `step` */
  shortMore?: boolean;
}) {
  const [shown, setShown] = useState(step ?? Infinity);
  const status = isApiError(query.error) ? query.error.status : null;
  const denied = status === 401 || status === 403 || status === 404;
  if (query.isPending || (query.isError && (!query.isFetchNextPageError || denied))) {
    return <LoadNotice status={query.isPending ? 'loading' : 'failed'} name={name} failureDetail={errorMessage(query.error)}
      onRetry={() => void query.refetch()} variant="panel" />;
  }
  const items = [...new Map(query.data?.pages.flatMap((page) => page.items.map((item) => [item.id, item] as const))).values()];
  const visible = filter ? items.filter(filter) : items;
  const rows = visible.slice(0, shown);
  const hidden = visible.length > rows.length;
  const more = () => {
    if (step === undefined) { void query.fetchNextPage(); return; }
    const next = shown + step;
    setShown(next);
    if (next > visible.length && query.hasNextPage) void query.fetchNextPage();
  };
  return <>
    {rows.length ? <ul role="list" className={listClassName} aria-label={name}>
      {rows.map((item) => <li key={item.id} className={itemClassName}>{row(item)}</li>)}
    </ul> : <p>{query.hasNextPage ? '이 페이지에는 해당 항목이 없어요. 더 찾아볼 수 있어요.' : empty}</p>}
    {query.isFetchNextPageError && <p role="alert">다음 페이지를 가져오지 못했어요. {errorMessage(query.error)}</p>}
    {/* Card lists (step) and lists asking for shortMore show a short centred "더 보기"; the list name stays in the accessible name */}
    {(hidden || query.hasNextPage) && <button type="button" className={`${BUTTON} ${shortMore ? 'self-center' : 'self-start'}`}
      disabled={query.isFetching && !hidden} aria-label={`${name} 더 보기`}
      onClick={more}>{shortMore ? '더 보기' : `${name} 더 보기`}</button>}
  </>;
}

export function AllianceDirectory({ userId, mode, ownId, disabled, onSelect, openId, onClose, detail, selectedId, header, search = '' }: {
  userId: number; mode: 'recruiting' | 'opponents' | 'history'; ownId?: number; disabled?: boolean;
  onSelect: (alliance: AllianceSummary) => void;
  /** 대결 신청: the opponent picked so far */
  selectedId?: number | null;
  /** Drawn inside the list box, right under its heading (the search field) */
  header?: ReactNode;
  /** 연합 찾기·대결 신청: only alliances whose ID starts with this, or whose name or one of whose schools contains it */
  search?: string;
  /** 연합 찾기: the card whose detail popover is open, how to close it and what it shows */
  openId?: number | null; onClose?: () => void; detail?: (alliance: AllianceSummary) => ReactNode;
}) {
  const query = useAllianceDirectory(userId, mode);
  // 연합 찾기·대결 신청 search: school names come from the cards' own school lists (cached), so only alliances behind 더 보기 are fetched
  const term = search.trim().toLowerCase();
  const allianceIds = mode !== 'history' ? (query.data?.pages.flatMap((page) => page.items.map((item) => item.id)) ?? []) : [];
  const schoolNames = useAllianceSchoolNames(userId, allianceIds, term !== '');
  const matches = (item: AllianceSummary) => !term || String(item.id).startsWith(term) || item.name.toLowerCase().includes(term)
    || (schoolNames.get(item.id) ?? []).some((school) => school.toLowerCase().includes(term));
  const name = mode === 'recruiting' ? '연합 목록' : mode === 'opponents' ? '상대 연합 목록' : '이전 소속 연합 목록';
  // 연합 찾기: one card per alliance with its schools, two to a row
  // No box of its own: the list sits straight on the tab
  if (mode === 'recruiting') return <div className="flex flex-col gap-2 text-xs">
    <h3 className="text-sm font-black">{name}</h3>
    {header}
    <PageRows name={name} query={query} empty="표시할 연합이 없어요." itemClassName="min-w-0 break-words" listClassName="grid grid-cols-2 gap-2"
      filter={matches} row={(item) => <AllianceCard userId={userId} alliance={item} disabled={disabled} open={openId === item.id}
        onOpenChange={(next) => { if (next) onSelect(item); else onClose?.(); }}>{detail?.(item)}</AllianceCard>} />
  </div>;
  // 대결 신청: the same cards, with 선택 instead of 상세 보기
  if (mode === 'opponents') return <div className={PANEL}>
    <h3 className="text-sm font-black">{name}</h3>
    {header}
    <PageRows name={name} query={query} empty="표시할 연합이 없어요." itemClassName="min-w-0 break-words" listClassName="grid grid-cols-2 gap-2" step={4}
      filter={(item) => item.id !== ownId && item.memberCount === ALLIANCE_MAX_SCHOOLS && matches(item)}
      row={(item) => <AllianceCardFrame userId={userId} alliance={item} badge={false} selected={selectedId === item.id} action={
        <PickWithPreview alliance={item} picked={selectedId === item.id} disabled={disabled} onPick={() => onSelect(item)}>{detail?.(item)}</PickWithPreview>
      } />} />
  </div>;
  // 이력: the same cards, with 종료 대결 보기 (the picked one stays tinted while its matches show below)
  return <div className={PANEL}>
    <h3 className="text-sm font-black">{name}</h3>
    <PageRows name={name} query={query} empty="표시할 연합이 없어요." itemClassName="min-w-0 break-words" listClassName="grid grid-cols-2 gap-2" step={4}
      row={(item) => <AllianceCardFrame userId={userId} alliance={item} badge={false} selected={selectedId === item.id} action={
        <button type="button" className={`${BUTTON} w-full ${selectedId === item.id ? 'plaque-yellow' : ''}`} disabled={disabled}
          aria-pressed={selectedId === item.id} aria-label={`${item.name} 종료 대결 보기`} onClick={() => onSelect(item)}>종료 대결 보기</button>
      } />} />
  </div>;
}

/**
 * One alliance as a half-width card: status row, name and expiry, member schools, then `action` at the bottom.
 * 연합 찾기 shows 모집 중/정원 마감 and 학교 n/2; the opponent list (all full) shows neither. `selected` tints the card.
 */
function AllianceCardFrame({ userId, alliance, badge = true, selected = false, action }: {
  userId: number; alliance: AllianceSummary; badge?: boolean; selected?: boolean; action: ReactNode;
}) {
  const full = alliance.memberCount >= ALLIANCE_MAX_SCHOOLS;
  return <AllianceCardShell userId={userId} allianceId={alliance.id} name={alliance.name} selected={selected} action={action}
    top={badge && <div className="flex items-center justify-between gap-1">
      <span data-testid="alliance-card-status" className={`border-2 px-1 py-0.5 text-[11px] font-bold ${full ? 'border-[#b91c1c] bg-[#fee2e2] text-[#991b1b]' : 'border-[#15803d] bg-[#dcfce7] text-[#166534]'}`}>
        {full ? '정원 마감' : '모집 중'}
      </span>
      <span className="text-[11px] font-bold">학교 {alliance.memberCount}/{ALLIANCE_MAX_SCHOOLS}</span>
    </div>}>
    <p className="text-[11px]">{date.format(new Date(alliance.expiredAt))} 만료</p>
  </AllianceCardShell>;
}

/** The card itself: optional top row, the alliance name with `children` under it, its member schools, then `action` at the bottom. */
function AllianceCardShell({ userId, allianceId, name, top, selected = false, action, children }: {
  userId: number; allianceId: number; name: string; top?: ReactNode; selected?: boolean; action: ReactNode; children: ReactNode;
}) {
  const schools = useAllianceSchools(userId, allianceId);
  // Half-width card: status row on top, then the name and details, so nothing is squeezed side by side
  return <article aria-label={name} className={`flex h-full flex-col gap-2 border-2 border-[#261608] p-2 shadow-[2px_2px_0px_#261608] ${selected ? 'bg-[#fef9c3]' : 'bg-white/70'}`}>
    {top}
    <div className="flex flex-col gap-1">
      <h4 className="text-sm font-black">{name}</h4>
      {children}
    </div>
    {schools.isSuccess ? <ul role="list" aria-label={`${name} 소속 학교`} className="flex flex-col gap-1">
      {schools.data.map((school) => <li key={school.id} className="flex min-w-0 items-center gap-1.5">
        <SchoolLogo school={school} className="size-6" />
        <span className="min-w-0 text-[11px] font-bold">{school.name}</span>
      </li>)}
    </ul> : <p>{schools.isError ? '소속 학교를 불러오지 못했어요.' : '소속 학교를 불러오는 중이에요.'}</p>}
    <div className="mt-auto flex flex-col">{action}</div>
  </article>;
}

/** Hover (or keyboard focus) lifts the alliance detail above 선택; leaving closes it after a moment, so the pointer can move onto it. */
const PREVIEW_CLOSE_MS = 30;

function PickWithPreview({ alliance, picked, disabled, onPick, children }: {
  alliance: AllianceSummary; picked: boolean; disabled?: boolean; onPick: () => void; children: ReactNode;
}) {
  const [peek, setPeek] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const panelId = useId();
  const show = () => { window.clearTimeout(timer.current); setPeek(true); };
  const hide = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setPeek(false), PREVIEW_CLOSE_MS); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return <div ref={wrap} className="flex flex-col" onMouseEnter={show} onMouseLeave={hide}>
    <button ref={button} type="button" className={`${BUTTON} w-full ${picked ? 'plaque-yellow' : ''}`} disabled={disabled} aria-pressed={picked}
      aria-label={`${alliance.name} 선택`} aria-describedby={peek ? panelId : undefined}
      onFocus={show} onBlur={hide} onClick={onPick}>{picked ? '선택됨' : '선택'}</button>
    {children && <PopoverPanel open={peek} onClose={() => setPeek(false)} anchorRef={wrap} triggerRef={button} id={panelId}
      title={`연합 #${alliance.id} 상세`} autoFocus={false} hideTitle onMouseEnter={show} onMouseLeave={hide}>
      {children}
    </PopoverPanel>}
  </div>;
}

function AllianceCard({ userId, alliance, disabled, open, onOpenChange, children }: {
  userId: number; alliance: AllianceSummary; disabled?: boolean; open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode;
}) {
  return <AllianceCardFrame userId={userId} alliance={alliance} action={
    <Popover open={open} onOpenChange={onOpenChange} title={`연합 #${alliance.id} 상세`} trigger="상세 보기"
      triggerLabel={`${alliance.name} 상세 보기`} triggerClassName={`${BUTTON} w-full`} disabled={disabled}>
      {children}
    </Popover>
  } />;
}

/** A school's logo (the bundled one, then its initial, when the server has none). Decorative: the name is next to it. */
function SchoolLogo({ school, className }: { school: { id: number; name: string; logoUrl?: string | null }; className: string }) {
  return <span aria-hidden="true" className={`grid shrink-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden border-2 border-[#261608] bg-[#0284c7] text-[11px] font-bold text-white ${className}`}>
    <ImageFallback url={school.logoUrl ?? undefined} defaultUrl={SCHOOL_LOGO_ASSETS[school.id as SchoolId]} name={school.name} className="size-full" />
  </span>;
}

/** 우리 연합: each member school as logo · name · the points it earned for the alliance */
export function AllianceMemberList({ userId, allianceId }: { userId: number; allianceId: number }) {
  const query = useAllianceSchools(userId, allianceId);
  if (query.isPending || query.isError) return <LoadNotice status={query.isError ? 'failed' : 'loading'} name="소속 학교"
    failureDetail={errorMessage(query.error)} onRetry={() => void query.refetch()} variant="panel" />;
  return query.data.length ? <ul role="list" className="flex flex-col gap-2" aria-label="소속 학교">
    {query.data.map((school) => <li key={school.id} className="flex min-w-0 items-center gap-2">
      <SchoolLogo school={school} className="size-8" />
      <span className="min-w-0 flex-1 break-words font-bold">{school.name}</span>
      <span data-testid="alliance-member-score" className="shrink-0 font-bold">
        {typeof school.score === 'number' ? `${school.score.toLocaleString()}점` : '—'}
      </span>
    </li>)}
  </ul> : <p>현재 소속 학교가 없어요.</p>;
}

export function AllianceSchoolList({ userId, allianceId }: { userId: number; allianceId: number }) {
  const query = useAllianceSchools(userId, allianceId);
  if (query.isPending || query.isError) return <LoadNotice status={query.isError ? 'failed' : 'loading'} name="소속 학교"
    failureDetail={errorMessage(query.error)} onRetry={() => void query.refetch()} variant="panel" />;
  return query.data.length ? <ul role="list" className="flex flex-wrap gap-2" aria-label="소속 학교">
    {query.data.map((school) => <li key={school.id} className="flex items-center gap-1 break-words">
      {school.logoUrl && <img className="size-5 object-contain" width={20} height={20} src={school.logoUrl} alt="" />}
      {school.name}
    </li>)}
  </ul> : <p>현재 소속 학교가 없어요.</p>;
}

type Decision = 'approve' | 'reject';

export function AllianceApplicationList({ userId, visible, allianceId, busy, onDecide, onShowSchool }: {
  userId: number; visible: boolean; allianceId?: number; busy?: boolean;
  /** ✓/✕: the caller asks for confirmation */
  onDecide?: (id: number, decision: Decision, universityName: string) => void;
  /** 받은 신청: clicking the applicant school's name shows it on the map */
  onShowSchool?: (schoolId: number) => void;
}) {
  const query = useAllianceApplications(userId, visible, allianceId);
  const sent = allianceId === undefined;
  const name = sent ? '우리 학교가 보낸 가입 신청' : '받은 가입 신청';
  // 받은 신청: the field under the heading keeps an application whose number starts with the text or whose school contains it
  const [search, setSearch] = useState('');
  const searchId = useId();
  const term = search.trim().toLowerCase();
  const matches = (item: ApplicationRow) => !term || String(item.id).startsWith(term) || item.university.name.toLowerCase().includes(term);
  return <section aria-label={name} className={PANEL}>
    <h3 className="text-sm font-black">{name}</h3>
    {!sent && <>
      <label htmlFor={searchId} className="sr-only">{name} 검색</label>
      <input type="search" id={searchId} placeholder="신청 번호 · 학교" autoComplete="off" value={search}
        onChange={(event) => setSearch(event.target.value)} className={SEARCH_INPUT} />
    </>}
    <PageRows name={name} query={query} empty="가입 신청이 없어요." filter={sent ? undefined : matches} shortMore={sent} row={(item) => <ApplicationRow item={item} sent={sent} busy={busy}
      onShowSchool={onShowSchool} onDecide={onDecide && ((decision) => onDecide(item.id, decision, item.university.name))} />} />
  </section>;
}

function ApplicationRow({ item, sent, busy, onShowSchool, onDecide }: {
  item: ApplicationRow; sent: boolean; busy?: boolean; onShowSchool?: (schoolId: number) => void; onDecide?: (decision: Decision) => void;
}) {
  const school = item.university;
  return <div className="flex items-center gap-2">
    {!sent && <SchoolLogo school={school} className="size-8" />}
    <div className="min-w-0 flex-1">
      <p className="font-bold">
        {sent ? item.alliance.name : onShowSchool ? <button type="button" className="cursor-pointer font-bold underline underline-offset-2 hover:text-[#8b5327]"
          aria-label={`${school.name} 지도에서 보기`} title="지도에서 보기" onClick={() => onShowSchool(school.id)}>{school.name}</button>
          : school.name} · {applicationLabel[item.status]}
      </p>
      <p>{sent ? '' : `#${item.id} · `}{date.format(new Date(item.createdAt))} 신청</p>
    </div>
    {item.status === 'PENDING' && onDecide && <div className="flex shrink-0 gap-2">
      <button type="button" className={`${ICON_BUTTON} plaque-yellow`} disabled={busy} aria-label={`${school.name} 가입 신청 승인`}
        title="승인" onClick={() => onDecide('approve')}><Check className="size-3.5" strokeWidth={3} aria-hidden="true" /></button>
      <button type="button" className={ICON_BUTTON} disabled={busy} aria-label={`${school.name} 가입 신청 거절`}
        title="거절" onClick={() => onDecide('reject')}><X className="size-3.5" strokeWidth={3} aria-hidden="true" /></button>
    </div>}
  </div>;
}

const invitationBlockLabel: Record<InvitationApprovalBlock, string> = {
  ALREADY_PROCESSED: '이미 처리된 초대예요.',
  ALLIANCE_NOT_ACTIVE: '대결 중이거나 만료된 연합의 초대는 처리할 수 없어요.',
  ALLIANCE_FULL: '연합 정원이 찼어요.',
  UNIVERSITY_ALREADY_JOINED: '초대받은 학교가 이미 다른 연합에 속해 있어요.',
};

export function AllianceInvitationList({ userId, visible, allianceId, busy, onDecide }: {
  userId: number; visible: boolean; allianceId?: number; busy?: boolean;
  onDecide?: (item: InvitationRow, decision: 'approve' | 'reject') => void;
}) {
  const query = useAllianceInvitations(userId, visible, allianceId);
  const received = allianceId === undefined;
  const name = received ? '받은 연합 초대' : '보낸 연합 초대';
  // Only in 우리 연합, which is not boxed: a divider instead of a frame
  return <section aria-label={name} className="flex flex-col gap-2 border-t-2 border-[#261608] pt-2 text-xs">
    <h3 className="text-sm font-black">{name}</h3>
    <PageRows name={name} query={query} empty="연합 초대가 없어요." row={(item) => {
      const target = received ? item.alliance.name : item.university.name;
      const block = item.approvalBlockReason;
      return <>
        <p className="font-bold">{target} · {applicationLabel[item.status]}</p>
        <p>{date.format(new Date(item.createdAt))} 초대</p>
        {item.status === 'PENDING' && block && <p>{invitationBlockLabel[block]}</p>}
        {item.status === 'PENDING' && onDecide && <div className="flex flex-wrap gap-2">
          <button type="button" className={`${BUTTON} plaque-yellow`} disabled={busy || block !== null}
            aria-label={`${target} 초대 승인`} onClick={() => onDecide(item, 'approve')}>승인</button>
          <button type="button" className={BUTTON} disabled={busy || block === 'ALLIANCE_NOT_ACTIVE'}
            aria-label={`${target} 초대 거절`} onClick={() => onDecide(item, 'reject')}>거절</button>
        </div>}
      </>;
    }} />
  </section>;
}

export function AllianceMatchList({ userId, allianceId, visible, history = false, filters, title, selected, onSelect, onClose, cards = false, step, detail, detailAside }: {
  userId: number; allianceId: number; visible: boolean; history?: boolean; filters?: MatchFilters; title?: string; selected: number | null; onSelect: (id: number) => void;
  /** Cards with a detail popover: it was closed (Escape, a click outside, scrolling) */
  onClose?: () => void;
  /** 신청 현황: the opponent as a half-width card, like the 새 신청 opponent list */
  cards?: boolean;
  /** Show this many cards at first and this many more per 더 보기 */
  step?: number;
  /** Cards only: what 상세 보기 shows in a popover above the card (instead of the parent drawing it below) */
  detail?: (matchId: number) => ReactNode;
  /** Cards only: shown at the right of the popover title (the match status) */
  detailAside?: (matchId: number) => ReactNode;
}) {
  const query = useFilteredAllianceMatches(userId, allianceId, filters ?? (history ? { status: 'FINISHED' } : {}), visible);
  const name = title ?? (history ? '종료 대결 이력' : '대결 목록');
  // Cards: the field under the heading keeps a match when its number starts with the text, or the opponent alliance's
  // name or one of its schools contains it. School names come from the cards' own school lists, so only opponents whose
  // card is not drawn yet (behind 더 보기) are fetched, and only while something is typed.
  const [search, setSearch] = useState('');
  const searchId = useId();
  const term = search.trim().toLowerCase();
  const opponentIds = cards ? (query.data?.pages.flatMap((page) => page.items.map((item) => item.opponent.id)) ?? []) : [];
  const schoolNames = useAllianceSchoolNames(userId, opponentIds, term !== '');
  const matches = (item: MatchRow) => !term || String(item.id).startsWith(term) || item.opponent.name.toLowerCase().includes(term)
    || (schoolNames.get(item.opponent.id) ?? []).some((school) => school.toLowerCase().includes(term));
  if (cards) return <div className={PANEL}>
    <h3 className="text-sm font-black">{name}</h3>
    <label htmlFor={searchId} className="sr-only">{name} 검색</label>
    <input type="search" id={searchId} placeholder="대결 번호 · 연합 · 학교" autoComplete="off" value={search}
      onChange={(event) => setSearch(event.target.value)} className={SEARCH_INPUT} />
    <PageRows name={name} query={query} empty="표시할 대결이 없어요." itemClassName="min-w-0 break-words" listClassName="grid grid-cols-2 gap-2" step={step}
      filter={matches}
      row={(item) => <AllianceCardShell userId={userId} allianceId={item.opponent.id} name={item.opponent.name} selected={selected === item.id} action={
        detail ? <Popover open={selected === item.id} onOpenChange={(next) => { if (next) onSelect(item.id); else onClose?.(); }} title={`대결 #${item.id} 상세`} titleAside={detailAside?.(item.id)}
          trigger="상세 보기" triggerLabel={`${item.opponent.name} 대결 #${item.id} 상세 보기`} triggerClassName={`${BUTTON} w-full`}>
          {detail(item.id)}
        </Popover>
          : <button type="button" className={`${BUTTON} w-full ${selected === item.id ? 'plaque-yellow' : ''}`} aria-pressed={selected === item.id}
            onClick={() => onSelect(item.id)} aria-label={`${item.opponent.name} 대결 #${item.id} 상세 보기`}>상세 보기</button>
      }>
        <p className="text-[11px]">대결 #{item.id} · {item.durationHours}시간{item.status === 'REQUESTED' || item.result ? '' : ` · ${MATCH_STATUS_LABEL[item.status]}`}</p>
        {item.result && <p className="text-[11px] font-bold">{resultLabel[item.result]} · {item.myScore} : {item.opponentScore}</p>}
        {item.scheduledStartAt && <p className="text-[11px]">예약 {date.format(new Date(item.scheduledStartAt))}</p>}
      </AllianceCardShell>} />
  </div>;
  return <div className={PANEL}>
    <h3 className="text-sm font-black">{name}</h3>
    <PageRows name={name} query={query} empty="표시할 대결이 없어요." row={(item) => <>
      <p className="font-bold">{item.opponent.name} · {item.direction === 'INCOMING' ? '받은 대결' : '보낸 대결'} · {MATCH_STATUS_LABEL[item.status]}</p>
      {item.scheduledStartAt && <p>예약 {date.format(new Date(item.scheduledStartAt))}</p>}
      {item.endedAt && <p>{item.status === 'FINISHED' ? '종료' : '종료 예정'} {date.format(new Date(item.endedAt))}</p>}
      {item.result && <p>{resultLabel[item.result]} · {item.myScore} : {item.opponentScore}</p>}
      <button type="button" className={BUTTON} aria-pressed={selected === item.id} onClick={() => onSelect(item.id)}
        aria-label={`${item.opponent.name} 대결 #${item.id} 상세 보기`}>대결 #{item.id} 상세 보기</button>
    </>} />
  </div>;
}

/** 이력: past alliances as cards; 종료 대결 보기 lists that alliance's finished matches as cards, each opening its detail in a popover */
export function AllianceHistory({ userId, visible, detail, detailAside }: {
  userId: number; visible: boolean;
  detail: (alliance: AllianceSummary, id: number, close: () => void) => ReactNode;
  /** Shown at the right of the popover title (the match status) */
  detailAside?: (id: number) => ReactNode;
}) {
  const [alliance, setAlliance] = useState<AllianceSummary | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const close = () => setSelected(null);
  return <div className="flex flex-col gap-3 text-xs">
    <AllianceDirectory userId={userId} mode="history" selectedId={alliance?.id ?? null} onSelect={(item) => { setAlliance(item); setSelected(null); }} />
    {alliance && <AllianceMatchList key={alliance.id} userId={userId} allianceId={alliance.id} visible={visible} history title={`${alliance.name} 종료 대결`}
      selected={selected} onSelect={setSelected} onClose={close} cards step={4}
      detail={(id) => detail(alliance, id, close)} detailAside={detailAside} />}
  </div>;
}
