import { useId, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { useAuthSession } from '../api/ApiProvider';
import { ApiLoginPhone } from './onboarding/ApiLoginPhone';
import { ApiSignupPhone } from './onboarding/ApiSignupPhone';
import { AUTH_ENTRY_ICONS, AUTH_ENTRY_ICON_CLASS } from './onboarding/OnboardingSteps';

export type GuestAuthTab = 'login' | 'signup';

const TABS = [
  { id: 'login', label: '로그인', Icon: AUTH_ENTRY_ICONS.login },
  { id: 'signup', label: '회원가입', Icon: AUTH_ENTRY_ICONS.signup },
] as const;

interface GuestAuthCardProps {
  tab: GuestAuthTab;
  onTabChange: (tab: GuestAuthTab) => void;
  onSignedIn: () => void;
  onGoToCampus: () => void;
  onSignupChange: (active: boolean) => void;
  signupVersion: number;
}

export function GuestAuthCard({ tab, onTabChange, onSignedIn, onGoToCampus, onSignupChange, signupVersion }: GuestAuthCardProps) {
  const id = useId();
  const signedIn = useAuthSession().status === 'signed-in';
  const card = useRef<HTMLDivElement>(null);
  const focusPanel = useRef<GuestAuthTab | null>(null);
  const selectFromPanel = (next: GuestAuthTab) => {
    focusPanel.current = next;
    onTabChange(next);
  };

  useLayoutEffect(() => {
    if (focusPanel.current !== tab) return;
    focusPanel.current = null;
    const panel = card.current?.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])');
    (panel?.querySelector<HTMLInputElement>('input:not([type="hidden"]):not(:disabled)') ?? panel)?.focus();
  }, [tab]);

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    let next: GuestAuthTab;
    switch (event.key) {
      case 'Home': next = 'login'; break;
      case 'End': next = 'signup'; break;
      case 'ArrowLeft':
      case 'ArrowRight': next = tab === 'login' ? 'signup' : 'login'; break;
      default: return;
    }
    event.preventDefault();
    onTabChange(next);
    card.current?.querySelector<HTMLButtonElement>(`[data-auth-tab="${next}"]`)?.focus();
  };

  return (
    <div ref={card} className="guest-auth-card" data-touch-area="44">
      <div className="guest-auth-tabs" role="tablist" aria-label="로그인 또는 회원가입">
        {TABS.map(({ id: name, label, Icon }) => (
          <button key={name} id={`${id}-${name}-tab`} data-auth-tab={name} type="button" role="tab"
            aria-selected={tab === name} aria-controls={`${id}-${name}-panel`} tabIndex={tab === name ? 0 : -1}
            onClick={() => onTabChange(name)} onKeyDown={onTabKey}>
            <Icon aria-hidden="true" className={AUTH_ENTRY_ICON_CLASS} />{label}
          </button>
        ))}
      </div>
      {TABS.map(({ id: name }) => (
        <div key={name} id={`${id}-${name}-panel`} data-auth-panel={name} role="tabpanel" hidden={tab !== name}
          aria-labelledby={`${id}-${name}-tab`} tabIndex={tab === name ? (name === 'login' && signedIn ? 0 : -1) : undefined}>
          {name === 'login'
            ? <ApiLoginPhone variant="inline" onSignedIn={onSignedIn} onGoToSignup={() => selectFromPanel('signup')} />
            : <ApiSignupPhone key={signupVersion} variant="inline" onProgressChange={onSignupChange}
                onGoToLogin={() => selectFromPanel('login')}
                onGoToCampus={signedIn ? onGoToCampus : () => { onGoToCampus(); selectFromPanel('login'); }} />}
        </div>
      ))}
    </div>
  );
}
