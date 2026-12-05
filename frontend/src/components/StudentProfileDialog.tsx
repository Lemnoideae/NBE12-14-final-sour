import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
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
    onClick={(event) => {
      // A native ::backdrop click targets the dialog itself; close only when it lands outside the dialog's box.
      if (event.target !== event.currentTarget) return;
      event.stopPropagation();
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
    }}
    className="item-purchase-dialog rpg-box bg-[#fffbeb] p-4 font-pixel text-[#261608]">
    {/* A small brown X box in the dialog's top-right corner: 44px to tap, the visible box is 28px.
        right-2 + the 8px inset of the box lines its right edge up with the content's p-4 edge below. */}
    <button ref={closeRef} type="button" autoFocus aria-label="닫기" title="닫기"
      className="group absolute right-2 top-1 grid size-11 cursor-pointer place-items-center focus-visible:outline-none"
      onClick={onClose}>
      <span data-testid="close-box" className="grid size-7 place-items-center border-2 border-[#261608] bg-[#8b5327] text-[#fffbeb] shadow-[2px_2px_0_#261608] group-hover:bg-[#6f4120] group-active:translate-x-px group-active:translate-y-px group-active:shadow-none group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-[#261608]">
        <X aria-hidden="true" className="size-4" strokeWidth={3} />
      </span>
    </button>
    <h1 id={`${id}-title`} className="pr-10 text-sm font-black">학생 정보</h1>
    <div className="my-3 text-xs">
      {!signedIn ? <p>로그인하면 학생 정보를 볼 수 있어요.</p> : profile.isPending
        ? <p role="status">학생 정보를 불러오고 있어요.</p> : profile.isError
          ? notFound ? <p>탈퇴했거나 찾을 수 없는 학생이에요.</p> : <div role="alert"><p>{errorMessage(profile.error)}</p>
            <button type="button" className={button} onClick={() => void profile.refetch()}>다시 시도</button></div>
          : <StudentProfileCard info={profile.data} label={`${profile.data.nickname} 학생 정보`} clickPowerHidden />}
    </div>
    {!signedIn && onGoToLogin && <div className="flex flex-wrap gap-2">
      <button type="button" className={button} onClick={() => { onClose(); onGoToLogin(); }}>로그인</button>
    </div>}
  </dialog>;
}
