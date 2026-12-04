import { useRef, useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { UserRound } from 'lucide-react';
import { useApiClient, useAuthSession } from '../api/ApiProvider';
import { logout } from '../api/auth';
import { errorMessage } from '../api/errors';
import { useIsAdmin, useMyInfo } from '../api/users';
import { validImageUrl } from '../utils/sharedImages';
import { MOCK_TOOLS } from '../utils/mockTools';

type ProfileAction = 'my_info' | 'member_support' | 'nickname' | 'password' | 'admin' | 'withdrawal';

export function adminMenuVisible(toolsBuild: boolean, isAdmin: boolean): boolean {
  return toolsBuild || isAdmin;
}

interface GameProfileBarProps {
  mode: 'api' | 'mock';
  serviceChrome: boolean;
  nickname: string;
  onNavigate: (action: ProfileAction) => void;
  onCampus: () => void;
  tools?: ReactNode;
}

function ProfileIcon({ url }: { url: string | null | undefined }) {
  const [failed, setFailed] = useState(false);
  return <span className="size-6 shrink-0 flex items-center justify-center" aria-hidden="true">
    {url && validImageUrl(url) && !failed
      ? <img src={url} alt="" className="size-6 border-2 border-[#261608] object-cover" onError={() => setFailed(true)} />
      : <UserRound className="size-4 shrink-0" aria-hidden="true" />}
  </span>;
}

function MemberProfile({ nickname, onNavigate, serviceChrome }: Pick<GameProfileBarProps, 'nickname' | 'onNavigate' | 'serviceChrome'>) {
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const client = useApiClient();
  const isAdmin = useIsAdmin();
  const me = useMyInfo();
  const signedIn = useAuthSession().status === 'signed-in';
  const imageUrl = signedIn && !me.isError ? me.data?.profileImageUrl : null;
  const signOut = useMutation({ mutationFn: () => logout(client) });
  const close = () => {
    if (details.current) details.current.open = false;
  };
  const navigate = (action: ProfileAction) => {
    close();
    summary.current?.focus();
    onNavigate(action);
  };

  return (
    <details ref={details} className="game-profile" onBlur={(event) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
    }} onKeyDown={(event) => {
      if (event.key === 'Escape' && details.current?.open) {
        event.stopPropagation();
        close();
        summary.current?.focus();
      }
    }}>
      <summary ref={summary} className="game-profile-trigger">
        {serviceChrome && <ProfileIcon key={imageUrl ?? ''} url={imageUrl} />}
        <span className="game-profile-label">프로필 ·</span>{' '}
        <span className="game-profile-name">{nickname}</span>
      </summary>
      <div className="game-profile-actions">
        {serviceChrome && <p className="game-profile-menu-name">{nickname}</p>}
        <button type="button" onClick={() => navigate('my_info')}>
          <span className="game-profile-icon" aria-hidden="true">👤</span>내 정보
        </button>
        <button type="button" onClick={() => navigate('member_support')}>
          <span className="game-profile-icon" aria-hidden="true">💬</span>문의
        </button>
        <button type="button" onClick={() => navigate('nickname')}>
          <span className="game-profile-icon" aria-hidden="true">✏️</span>닉네임 변경
        </button>
        <button type="button" onClick={() => navigate('password')}>
          <span className="game-profile-icon" aria-hidden="true">🔑</span>비밀번호 변경
        </button>
        {adminMenuVisible(MOCK_TOOLS, isAdmin) && <button type="button" onClick={() => navigate('admin')}>
          <span className="game-profile-icon" aria-hidden="true">🛠️</span>관리자 메뉴
        </button>}
        <hr className="game-profile-separator" />
        <button type="button" className="game-profile-withdrawal" onClick={() => navigate('withdrawal')}>
          <span className="game-profile-icon" aria-hidden="true">⚠️</span>회원 탈퇴
        </button>
        <button type="button" aria-disabled={signOut.isPending || undefined} onClick={(event) => {
          event.currentTarget.focus();
          if (!signOut.isPending) signOut.mutate();
        }}>
          <span className="game-profile-icon" aria-hidden="true">🚪</span>{signOut.isPending ? '로그아웃 중…' : '로그아웃'}
        </button>
        {signOut.isError && <p role="alert" className="p-2 text-red-800">로그아웃하지 못했어요. {errorMessage(signOut.error)}</p>}
      </div>
    </details>
  );
}

export function GameProfileBar({ mode, serviceChrome, nickname, onNavigate, onCampus, tools }: GameProfileBarProps) {
  return (
    <header className={`game-top-bar game-width${serviceChrome ? ' game-top-bar--service' : ''}`}>
      <button type="button" onClick={onCampus} className="game-brand" aria-label="대대대 내 캠퍼스" title={serviceChrome ? '대대대 / 대학교 대 대학교 - 캠퍼스 대항전' : undefined}>
        {serviceChrome ? <>
          <img src="/favicon.svg" alt="" width={28} height={28} className="shrink-0" />
          <span className="game-brand-copy"><span className="whitespace-nowrap">대대대 /</span>{' '}
            <span className="game-brand-caption text-xs text-[#775430]">대학교 대 대학교 - 캠퍼스 대항전</span>
          </span>
        </> : <>
          <span className="game-wordmark" aria-hidden="true">대</span>
          <span>대대대 <span className="game-brand-caption hidden sm:inline text-xs text-[#775430]">캠퍼스 대항전</span></span>
        </>}
      </button>
      {(tools || mode === 'api') && <div className="game-top-bar-actions ms-auto flex min-w-0 items-center gap-1 sm:gap-2">
        {tools}
        {mode === 'api' && <MemberProfile serviceChrome={serviceChrome} nickname={nickname} onNavigate={onNavigate} />}
      </div>}
    </header>
  );
}
