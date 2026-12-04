import { useEffect, useId, useRef } from 'react';
import { useAuthSession } from '../api/ApiProvider';
import { errorMessage, isApiError } from '../api/errors';
import { useUserProfile } from '../api/users';
import { StudentProfileCard } from './StudentProfileCard';

export function StudentProfileDialog({ userId, trigger, onClose, onGoToLogin }: {
  userId: number; trigger: HTMLButtonElement | null; onClose: () => void; onGoToLogin?: () => void;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const signedIn = useAuthSession().status === 'signed-in';
  const profile = useUserProfile(userId);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [trigger]);
  const notFound = isApiError(profile.error) && profile.error.status === 404;
  const button = 'pixel-plaque plaque-wood min-h-11 min-w-11 px-3 text-xs font-bold';
  return <dialog ref={ref} aria-labelledby={`${id}-title`}
    onCancel={(event) => { event.preventDefault(); event.stopPropagation(); onClose(); }}
    className="item-purchase-dialog rpg-box bg-[#fffbeb] p-4 font-pixel text-[#261608]">
    <h1 id={`${id}-title`} className="text-sm font-black">학생 정보</h1>
    <div className="my-3 text-xs">
      {!signedIn ? <p>로그인하면 학생 정보를 볼 수 있어요.</p> : profile.isPending
        ? <p role="status">학생 정보를 불러오고 있어요.</p> : profile.isError
          ? notFound ? <p>탈퇴했거나 찾을 수 없는 학생이에요.</p> : <div role="alert"><p>{errorMessage(profile.error)}</p>
            <button type="button" className={button} onClick={() => void profile.refetch()}>다시 시도</button></div>
          : <StudentProfileCard info={profile.data} label={`${profile.data.nickname} 학생 정보`} />}
    </div>
    <div className="flex flex-wrap gap-2">
      {!signedIn && onGoToLogin && <button type="button" className={button} onClick={() => { onClose(); onGoToLogin(); }}>로그인</button>}
      <button ref={closeRef} type="button" autoFocus className={button} onClick={onClose}>닫기</button>
    </div>
  </dialog>;
}
