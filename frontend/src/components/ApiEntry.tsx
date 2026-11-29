import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MessageCircleQuestion } from 'lucide-react';
import { useAuthSession } from '../api/ApiProvider';
import { useSessionRestore } from '../api/auth';
import { errorMessage } from '../api/errors';
import { GuestAuthCard, type GuestAuthTab } from './GuestAuthCard';
import { PhoneShellVariantContext } from './PhoneShell';
import { PublicUniversityTop } from './PublicUniversityTop';
import { SupportGuestScreenPhone } from './SupportGuestScreenPhone';
import { ApiSessionWatcher } from './onboarding/ApiLoginPhone';
import { AUTH_ENTRY_ICON_CLASS, SchoolBelt, TitleArt } from './onboarding/OnboardingSteps';

type GuestScreen = 'landing' | 'support';

function GuestLanding({ notice, hidden, onSupport, children }: {
  notice: string | null;
  hidden: boolean;
  onSupport: () => void;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (!hidden) heading.current?.focus({ preventScroll: true }); }, [hidden]);

  return (
    <main className="guest-entry game-backdrop" hidden={hidden}>
      <div className="guest-landing">
        <header className="guest-hero rpg-box">
          <div className="guest-hero-copy">
            <h1 ref={heading} tabIndex={-1} className="sr-only">대대대</h1>
            <div className="guest-title-art">
              <TitleArt logo="image" />
              <SchoolBelt motion="limited" />
            </div>
            <p>학교 이메일로 인증하고 클릭으로 우리 학교 순위를 끌어올리는 실시간 캠퍼스 대항전. 전국 대학과 겨루며 캠퍼스를 키워 보세요.</p>
            {notice && <p role="status" className="text-sm text-[#792e17]">{notice}</p>}
            {children}
            <button type="button" className="guest-support pixel-plaque plaque-parchment" onClick={onSupport}>
              <MessageCircleQuestion aria-hidden="true" className={AUTH_ENTRY_ICON_CLASS} /> 비회원 문의
            </button>
          </div>
        </header>
        <PublicUniversityTop />
      </div>
    </main>
  );
}

function GuestStep({ onBack }: { onBack: () => void }) {
  const main = useRef<HTMLElement>(null);
  useEffect(() => { main.current?.focus(); }, []);
  return (
    <main ref={main} tabIndex={-1} aria-label="비로그인 서비스" className="guest-entry game-backdrop" data-touch-area="44">
      <div className="guest-step">
        <PhoneShellVariantContext.Provider value="full">
          <SupportGuestScreenPhone onBack={onBack} />
        </PhoneShellVariantContext.Provider>
      </div>
    </main>
  );
}

/** Gate the entire private workspace, not just the wide layout. Keep signup's existing done step after auto-login. */
export function ApiEntry({ children }: { children: ReactNode }) {
  const session = useAuthSession();
  const restore = useSessionRestore();
  const [signingUp, setSigningUp] = useState(false);
  const [tab, setTab] = useState<GuestAuthTab>('login');
  const [route, setRoute] = useState<GuestScreen>('landing');
  const [signupVersion, setSignupVersion] = useState(0);
  const resetGuestAuth = () => {
    setSigningUp(false);
    setSignupVersion((prev) => prev + 1);
    setRoute('landing');
    setTab('login');
  };
  let content: ReactNode;
  if (session.status === 'signed-in' && !signingUp) {
    content = children;
  } else if (session.status === 'signed-out' && restore.isPending) {
    content = <main className="guest-entry guest-restore game-backdrop"><p role="status">로그인 상태를 확인하는 중…</p></main>;
  } else {
    const notice = (session.status === 'signed-out' && session.ended?.message)
      || (restore.isError ? `로그인 상태를 확인하지 못했습니다. ${errorMessage(restore.error)}` : null);
    content = <>
      <GuestLanding notice={notice} hidden={route === 'support'} onSupport={() => setRoute('support')}>
        <GuestAuthCard tab={tab} onTabChange={setTab} signupVersion={signupVersion} onSignedIn={resetGuestAuth}
          onSignupChange={setSigningUp} onGoToCampus={() => {
            setSigningUp(false);
            if (session.status === 'signed-in') setTab('login');
            else setSignupVersion((prev) => prev + 1);
          }} />
      </GuestLanding>
      {route === 'support' && <GuestStep onBack={() => setRoute('landing')} />}
    </>;
  }
  return <><ApiSessionWatcher onEnded={resetGuestAuth} />{content}</>;
}
