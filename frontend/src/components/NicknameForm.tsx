import { useState, type SubmitEvent } from 'react';
import { nicknameProblem, NICKNAME_RULE, SIGNUP_ERROR_CODES } from '../api/auth';
import { errorMessage, fieldErrorMap, isApiError } from '../api/errors';
import { useUpdateNickname } from '../api/users';
import { soundManager } from '../utils/sound';

const INPUT_CLASS = 'w-full bg-[#ffffff] border-2 border-[#261608] px-2.5 py-1.5 text-xs text-[#261608] focus:outline-none focus:bg-[#fef9c3] shadow-[inset_1px_1px_0px_#261608] disabled:bg-stone-100 disabled:text-stone-500';

type Notice = { kind: 'success' | 'error'; text: string };

export function NicknameForm({ current }: { current: string }) {
  const update = useUpdateNickname();
  /** Null shows the saved nickname. */
  const [draft, setDraft] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const value = draft ?? current;
  const unchanged = value === current;

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (update.isPending || unchanged) return;
    const problem = nicknameProblem(value);
    if (problem) {
      setNotice({ kind: 'error', text: problem });
      return;
    }
    soundManager.playTabSound();
    setNotice(null);
    update.mutate(value, {
      onSuccess: () => {
        setDraft(null);
        setNotice({ kind: 'success', text: '닉네임을 바꿨어요.' });
      },
      onError: (failure) => {
        const duplicated = isApiError(failure) && failure.code === SIGNUP_ERROR_CODES.nicknameDuplicated;
        setNotice({ kind: 'error', text: duplicated ? '이미 사용 중인 닉네임이에요. 다른 닉네임을 입력해 주세요.' : fieldErrorMap(failure).nickname ?? errorMessage(failure) });
      },
    });
  };

  return (
    <form onSubmit={submit} noValidate aria-label="닉네임 바꾸기" className="rpg-box p-3 bg-[#fdf5df] border-2 border-[#261608] shadow-[2px_2px_0px_#261608] flex flex-col gap-2">
      <label className="text-[10px] font-bold flex flex-col gap-1">
        닉네임
        <input
          type="text"
          value={value}
          onChange={(event) => { setDraft(event.target.value); setNotice(null); }}
          disabled={update.isPending}
          maxLength={NICKNAME_RULE.max}
          autoComplete="nickname"
          aria-invalid={notice?.kind === 'error'}
          aria-describedby="my-info-nickname-rule"
          className={INPUT_CLASS}
        />
      </label>
      <p id="my-info-nickname-rule" className="text-[9px] text-[#8b5327]">앞뒤 공백 없이 {NICKNAME_RULE.min}~{NICKNAME_RULE.max}자</p>
      <button type="submit" disabled={update.isPending || unchanged}
        className="pixel-plaque plaque-yellow px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-60 disabled:cursor-default">
        {update.isPending ? '저장하는 중…' : '닉네임 저장'}
      </button>
      {notice?.kind === 'success' && <p data-testid="my-info-result" role="status" className="text-[11px] font-bold text-[#14532d]">{notice.text}</p>}
      {notice?.kind === 'error' && <p data-testid="my-info-error" role="alert" className="text-[11px] font-bold text-[#7f1d1d]">{notice.text}</p>}
    </form>
  );
}
