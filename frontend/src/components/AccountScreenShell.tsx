import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useAuthSession } from '../api/ApiProvider';
import { errorMessage } from '../api/errors';
import { useMyInfo, type MyInfo } from '../api/users';
import { soundManager } from '../utils/sound';
import { LoadNotice } from './LoadNotice';
import { PhoneShell } from './PhoneShell';

export interface AccountScreenProps { onBack: () => void; onGoToLogin: () => void }

export function AccountScreenShell({ title, signedOutText, onBack, onGoToLogin, children }: AccountScreenProps & {
  title: string; signedOutText: string; children: (info: MyInfo) => ReactNode;
}) {
  const signedIn = useAuthSession().status === 'signed-in';
  const me = useMyInfo();
  const heading = useRef<HTMLHeadingElement>(null);
  const loading = signedIn && !me.data;
  useEffect(() => { if (!loading) heading.current?.focus(); }, [loading]);
  if (loading) return <LoadNotice status={me.isError ? 'failed' : 'loading'} name={title}
    failureDetail={errorMessage(me.error)} onRetry={() => void me.refetch()} onBack={onBack} backLabel="캠퍼스로" />;
  return <PhoneShell statusBar={false}>
    <div className="w-full bg-[#faecc7] border-b-2 border-[#261608] px-3 py-2 flex items-center gap-2 shrink-0 z-30">
      <button type="button" onClick={() => { soundManager.playTabSound(); onBack(); }} aria-label="캠퍼스로 돌아가기"
        className="pixel-plaque plaque-wood px-1.5 py-1 text-xs font-pixel font-bold flex items-center gap-0.5 cursor-pointer">
        <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" /><span>캠퍼스로</span>
      </button>
      <h1 ref={heading} tabIndex={-1} className="font-pixel text-sm font-black text-[#261608]">{title}</h1>
    </div>
    <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3 font-pixel text-[#261608]">
      {signedIn && me.data ? children(me.data) : <div role="status" className="rpg-box p-4 bg-[#fdf5df] border-2 border-[#261608] flex flex-col items-center gap-2 text-center">
        <p className="text-sm font-bold">{signedOutText}</p>
        <button type="button" onClick={onGoToLogin} className="pixel-plaque plaque-yellow px-3 py-1.5 text-xs font-bold cursor-pointer">로그인</button>
      </div>}
    </div>
  </PhoneShell>;
}
