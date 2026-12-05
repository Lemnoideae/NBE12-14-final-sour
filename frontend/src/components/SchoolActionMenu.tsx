import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Building2, FilePlus2, LogIn, MailPlus, RefreshCw, Send, X } from 'lucide-react';
import { useAuthSession } from '../api/ApiProvider';
import { ALLIANCE_ERROR_CODES, useApplyToAlliance, useInviteUniversity, useUniversityAlliance, type UniversityAlliance } from '../api/alliances';
import { errorMessage, isApiError } from '../api/errors';
import { useMyInfo } from '../api/users';

export interface SchoolActionTarget { id: number; name: string; score?: number; isMine: boolean }
export interface SchoolActionNavigation {
  onVisitSchool?: (id: number) => void;
  onGoToLogin?: () => void;
  visitBlocked?: string;
  allianceActionsEnabled?: boolean;
}
export interface DropdownPlacement { top: number; left: number; placement: 'top' | 'bottom'; maxWidth: number; maxHeight: number }

export function computeDropdownPosition(anchor: { left: number; top: number; width: number; bottom: number },
  panel: { width: number; height: number }, viewport: { width: number; height: number },
  preferredPlacement: 'top' | 'bottom' = 'bottom', gap = 6, margin = 8): DropdownPlacement {
  const maxWidth = Math.max(180, Math.min(260, viewport.width - margin * 2));
  const panelWidth = Math.min(panel.width > 0 ? panel.width : maxWidth, maxWidth);
  const panelHeight = panel.height > 0 ? panel.height : 220;
  const spaceAbove = Math.max(0, anchor.top - gap - margin);
  const spaceBelow = Math.max(0, viewport.height - anchor.bottom - gap - margin);
  const placement = preferredPlacement === 'top'
    ? (spaceAbove >= panelHeight || spaceAbove >= spaceBelow ? 'top' : 'bottom')
    : (spaceBelow >= panelHeight || spaceBelow >= spaceAbove ? 'bottom' : 'top');
  const maxHeight = Math.max(120, viewport.height - margin * 2);
  const clampedHeight = Math.min(panelHeight, maxHeight);
  const rawTop = placement === 'top' ? anchor.top - gap - clampedHeight : anchor.bottom + gap;
  const rawLeft = anchor.left + anchor.width / 2 - panelWidth / 2;
  return { top: Math.max(margin, Math.min(rawTop, viewport.height - clampedHeight - margin)),
    left: Math.max(margin, Math.min(rawLeft, viewport.width - panelWidth - margin)), placement, maxWidth, maxHeight };
}

type ItemsProps = SchoolActionNavigation & { school: SchoolActionTarget; source: 'mock' | 'api'; variant: 'dropdown' | 'accordion';
  onBusyChange?: (busy: boolean) => void; onAfterVisit?: () => void; onAfterLogin?: () => void };
const BUTTON = 'school-action-item';

export function SchoolActionItems({ school, source, variant, onVisitSchool, onGoToLogin, visitBlocked, allianceActionsEnabled,
  onBusyChange, onAfterVisit, onAfterLogin }: ItemsProps) {
  const [busy, setBusy] = useState(false);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  useEffect(() => () => { onBusyChange?.(false); }, [onBusyChange]);
  return <div className={`school-action-items${variant === 'accordion' ? ' school-action-accordion' : ''}`}>
    <button type="button" className={BUTTON} disabled={!onVisitSchool || !!visitBlocked || busy}
      onClick={() => { onAfterVisit?.(); onVisitSchool?.(school.id); }}><Building2 aria-hidden="true" />캠퍼스 방문</button>
    {visitBlocked && <p className="school-action-note">{visitBlocked}</p>}
    {school.isMine ? <AllianceUnavailable reason="내 학교에는 연합 요청을 보낼 수 없어요." />
      : source === 'mock' ? <AllianceUnavailable reason="목업에서는 연합 요청을 보낼 수 없어요." />
      : <ApiSchoolAlliance school={school} enabled={!!allianceActionsEnabled} onBusy={setBusy} onGoToLogin={onGoToLogin} onAfterLogin={onAfterLogin} />}
  </div>;
}

function AllianceUnavailable({ reason, status = false, alert = false }: { reason: string; status?: boolean; alert?: boolean }) {
  return <>
    <button type="button" className={BUTTON} disabled><FilePlus2 aria-hidden="true" />연합 가입 신청</button>
    <button type="button" className={BUTTON} disabled><MailPlus aria-hidden="true" />연합 초대</button>
    <p className={alert ? 'school-action-error' : 'school-action-note'} role={alert ? 'alert' : status ? 'status' : undefined}>{reason}</p>
  </>;
}

function ApiSchoolAlliance({ school, enabled, onBusy, onGoToLogin, onAfterLogin }: {
  school: SchoolActionTarget; enabled: boolean; onBusy: (busy: boolean) => void; onGoToLogin?: () => void; onAfterLogin?: () => void;
}) {
  const session = useAuthSession();
  const me = useMyInfo();
  if (session.status !== 'signed-in') return <><AllianceUnavailable reason="연합 기능을 이용하려면 로그인해 주세요." />
    {onGoToLogin && <button type="button" className={BUTTON} onClick={() => { onAfterLogin?.(); onGoToLogin(); }}><LogIn aria-hidden="true" />로그인</button>}</>;
  if (!enabled) return <AllianceUnavailable reason="연합 기능을 사용할 수 없어요." />;
  if (me.isError) return <><AllianceUnavailable reason="내 학교를 확인하지 못했어요." alert />
    <button type="button" className={BUTTON} onClick={() => void me.refetch()}><RefreshCw aria-hidden="true" />다시 시도</button></>;
  if (!me.data) return <AllianceUnavailable reason="내 학교를 확인하는 중이에요." />;
  if (me.data.university.id === school.id) return <AllianceUnavailable reason="내 학교에는 연합 요청을 보낼 수 없어요." />;
  if (me.data.status !== 'ACTIVE') return <AllianceUnavailable reason="활동 중인 회원만 연합 기능을 이용할 수 있어요." />;
  return <SchoolAllianceActions key={me.data.id} userId={me.data.id} ownSchoolId={me.data.university.id} school={school} onBusy={onBusy} />;
}

type AllianceAction = { kind: 'invite' | 'apply'; alliance: UniversityAlliance };
function eligibleAction(own: UniversityAlliance | null, target: UniversityAlliance | null): AllianceAction | null {
  if (own && !target) return { kind: 'invite', alliance: own };
  if (!own && target) return { kind: 'apply', alliance: target };
  return null;
}
function blockedReason(alliance: UniversityAlliance) {
  if (alliance.status === 'IN_MATCH') return '대결 중인 연합에는 지금 요청할 수 없어요.';
  if (alliance.status === 'EXPIRED') return '만료된 연합에는 요청할 수 없어요.';
  return alliance.joinable ? null : '연합 정원이 찼어요.';
}
function isUncertain(error: unknown) { return !isApiError(error) || error.kind !== 'http' || error.status === null || error.status >= 500; }
function requestError(error: unknown) {
  if (isUncertain(error) || !isApiError(error)) return '응답을 확인하지 못했어요. 다시 보내기 전에 연합 화면의 보낸 내역을 확인해 주세요.';
  switch (error.code) {
    case ALLIANCE_ERROR_CODES.applicationPending: return '이미 대기 중인 초대나 가입 신청이 있어요. 연합 화면에서 내역을 확인해 주세요.';
    case ALLIANCE_ERROR_CODES.alreadyJoined: return '학교의 연합 소속이 바뀌었어요.';
    case ALLIANCE_ERROR_CODES.full: return '연합 정원이 찼어요.';
    case ALLIANCE_ERROR_CODES.notJoinable: return '지금은 대결 중이거나 만료된 연합이라 요청할 수 없어요.';
    default: return errorMessage(error);
  }
}

function SchoolAllianceActions({ userId, ownSchoolId, school, onBusy }: { userId: number; ownSchoolId: number; school: SchoolActionTarget; onBusy: (busy: boolean) => void }) {
  const own = useUniversityAlliance(userId, ownSchoolId);
  const target = useUniversityAlliance(userId, school.id);
  const applied = useApplyToAlliance(userId);
  const invited = useInviteUniversity(userId);
  const [confirmation, setConfirmation] = useState<AllianceAction | null>(null);
  const sending = useRef(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inviteRef = useRef<HTMLButtonElement>(null);
  const applyRef = useRef<HTMLButtonElement>(null);
  const previousAction = useRef<AllianceAction['kind'] | null>(null);
  const restoreActionFocus = useRef(false);
  const busy = applied.isPending || invited.isPending;
  const error = applied.error ?? invited.error;
  const uncertain = error && isUncertain(error);
  const result = invited.isSuccess ? '연합 초대를 보냈어요.' : applied.isSuccess ? '연합 가입 신청을 보냈어요.' : null;
  const action = own.isSuccess && target.isSuccess ? eligibleAction(own.data, target.data) : null;
  const blocked = action && blockedReason(action.alliance);
  const fetching = own.isFetching || target.isFetching;
  const fresh = own.isFetchedAfterMount && target.isFetchedAfterMount && !fetching;
  const retry = () => { void Promise.all([own.refetch(), target.refetch()]); };
  useEffect(() => {
    if (confirmation) cancelRef.current?.focus();
    else if (restoreActionFocus.current) {
      restoreActionFocus.current = false;
      (previousAction.current === 'invite' ? inviteRef : applyRef).current?.focus();
    }
  }, [confirmation]);
  const submit = async () => {
    if (sending.current || !confirmation || !fresh || blocked || action?.kind !== confirmation.kind || action.alliance.id !== confirmation.alliance.id) return;
    sending.current = true; onBusy(true); setConfirmation(null); applied.reset(); invited.reset();
    try {
      if (confirmation.kind === 'invite') await invited.mutateAsync({ allianceId: confirmation.alliance.id, universityId: school.id });
      else await applied.mutateAsync(confirmation.alliance.id);
    } catch { /* Mutation state owns the displayed error. */ }
    finally { sending.current = false; onBusy(false); }
  };
  if (result) return <AllianceUnavailable reason={result} status />;
  if (busy) return <AllianceUnavailable reason="연합 요청을 보내는 중이에요." />;
  if (own.isError || target.isError) return <><AllianceUnavailable reason="연합 정보를 확인하지 못했어요." />
    <p role="alert" className="school-action-error">{error ? requestError(error) : `연합 정보를 확인하지 못했어요. ${errorMessage(own.error ?? target.error)}`}</p>
    {!fetching && <button type="button" className={BUTTON} onClick={retry}><RefreshCw aria-hidden="true" />연합 정보 다시 시도</button>}</>;
  if (own.fetchStatus === 'paused' || target.fetchStatus === 'paused') return <AllianceUnavailable reason="연결이 복구되면 연합 정보를 확인해요." />;
  if (own.isPending || target.isPending) return <AllianceUnavailable reason="연합 정보를 확인하는 중이에요." />;
  const unavailableReason = !action ? (own.data && target.data ? '두 학교가 이미 연합에 소속되어 있어요.' : '두 학교 모두 연합에 소속되어 있지 않아요.') : blocked;
  const canConfirm = confirmation && fresh && !blocked && action?.kind === confirmation.kind && action.alliance.id === confirmation.alliance.id;
  return <>
    <button type="button" ref={applyRef} className={BUTTON} disabled={!!confirmation || action?.kind !== 'apply' || !fresh || !!blocked || !!uncertain}
      onClick={() => { if (action?.kind === 'apply') { applied.reset(); invited.reset(); previousAction.current = action.kind; setConfirmation(action); } }}><FilePlus2 aria-hidden="true" />연합 가입 신청</button>
    <button type="button" ref={inviteRef} className={BUTTON} disabled={!!confirmation || action?.kind !== 'invite' || !fresh || !!blocked || !!uncertain}
      onClick={() => { if (action?.kind === 'invite') { applied.reset(); invited.reset(); previousAction.current = action.kind; setConfirmation(action); } }}><MailPlus aria-hidden="true" />연합 초대</button>
    {action && <p className="school-action-note">{action.kind === 'invite' ? '우리 연합' : '선택한 학교의 연합'}: {action.alliance.name}</p>}
    {unavailableReason && <p className="school-action-note">{unavailableReason}</p>}
    {action && !unavailableReason && <p className="school-action-note">{action.kind === 'invite' ? '가입 신청은 상대 학교가 연합에 소속되어 있어야 해요.' : '초대는 우리 학교가 연합에 소속되어 있어야 해요.'}</p>}
    {!fresh && <p className="school-action-note">최신 연합 정보를 확인하는 중이에요.</p>}
    {confirmation && <p className="school-action-note">확인 중에는 다른 연합 요청을 선택할 수 없어요.</p>}
    {error && <p role="alert" className="school-action-error">{requestError(error)}</p>}
    {confirmation && <div className="school-action-confirm">
      <p>{confirmation.kind === 'invite' ? `${confirmation.alliance.name}에서 ${school.name}에 초대를 보내요.` : `우리 학교가 ${school.name} 소속 연합 ‘${confirmation.alliance.name}’에 가입을 신청해요.`}</p>
      {!canConfirm && <p>최신 연합 정보를 확인한 뒤 다시 선택해 주세요.</p>}
      <div className="school-action-confirm-actions">
        <button type="button" ref={cancelRef} className={BUTTON} onClick={() => { restoreActionFocus.current = true; setConfirmation(null); }}><X aria-hidden="true" />취소</button>
        <button type="button" className={`${BUTTON} school-action-confirm-submit`} disabled={!canConfirm || !!uncertain} onClick={() => void submit()}><Send aria-hidden="true" />{confirmation.kind === 'invite' ? '초대 보내기' : '가입 신청 보내기'}</button>
      </div>
    </div>}
  </>;
}

const dismissedOutsideEvents = new WeakSet<Event>();

/** True when `event` dismissed a `SchoolActionDropdown` on `pointerdown` outside capture. */
export function isDropdownDismissEvent(event: Event): boolean {
  return dismissedOutsideEvents.has(event);
}

type DropdownProps = SchoolActionNavigation & { id?: string; open: boolean; anchorEl: HTMLElement | null; school: SchoolActionTarget;
  source: 'mock' | 'api'; preferredPlacement?: 'top' | 'bottom'; showHeader?: boolean; onClose: () => void };

export function SchoolActionDropdown({ open, anchorEl, ...props }: DropdownProps) {
  if (!open || !anchorEl) return null;
  return <OpenSchoolActionDropdown {...props} anchorEl={anchorEl} />;
}

function OpenSchoolActionDropdown({ id, anchorEl, school, source, preferredPlacement = 'bottom', showHeader = true, onClose, ...navigation }:
  Omit<DropdownProps, 'open' | 'anchorEl'> & { anchorEl: HTMLElement }) {
  const generatedId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [lock, setLock] = useState(false);
  const [position, setPosition] = useState<DropdownPlacement>({ top: 8, left: 8, placement: preferredPlacement, maxWidth: 260, maxHeight: 220 });
  useLayoutEffect(() => {
    const update = () => {
      if (!anchorEl.isConnected && !lock) { onClose(); return; }
      const rect = anchorEl.getBoundingClientRect();
      const panel = panelRef.current?.getBoundingClientRect();
      const next = computeDropdownPosition(rect, { width: panel?.width ?? 0, height: panel?.height ?? 0 },
        { width: window.innerWidth, height: window.innerHeight }, preferredPlacement);
      setPosition(previous => Object.keys(next).every(key => previous[key as keyof DropdownPlacement] === next[key as keyof DropdownPlacement]) ? previous : next);
    };
    update();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    if (panelRef.current) observer?.observe(panelRef.current);
    observer?.observe(anchorEl);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => { observer?.disconnect(); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [anchorEl, lock, onClose, preferredPlacement]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (!lock) { onClose(); anchorEl.focus(); }
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (lock || panelRef.current?.contains(target) || anchorEl.contains(target)) return;
      dismissedOutsideEvents.add(event);
      onClose();
    };
    document.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', outside, true);
    return () => { document.removeEventListener('keydown', escape); document.removeEventListener('pointerdown', outside, true); };
  }, [anchorEl, lock, onClose]);
  return createPortal(<div ref={panelRef} id={id ?? generatedId} role="region" aria-label={`${school.name} 학교 메뉴`}
    data-school-action-dropdown="" data-placement={position.placement} className="school-action-panel school-action-dropdown font-pixel text-[#261608]"
    style={{ position: 'fixed', left: position.left, top: position.top, width: position.maxWidth, maxHeight: position.maxHeight, overflowY: 'auto', overscrollBehavior: 'contain', zIndex: 9999 }}>
    {showHeader && <header className="school-action-header"><strong>{school.name}</strong>{school.score !== undefined && <span>{school.score.toLocaleString('ko-KR')}점</span>}</header>}
    <SchoolActionItems {...navigation} school={school} source={source} variant="dropdown" onBusyChange={setLock} onAfterVisit={onClose} onAfterLogin={onClose} />
  </div>, document.body);
}
