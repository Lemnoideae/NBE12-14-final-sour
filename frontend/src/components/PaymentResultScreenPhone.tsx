import { useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '../api/ApiProvider';
import { confirmPayment, type PaymentConfirmRequest } from '../api/payments';
import { userKeys } from '../api/users';
import { PhoneShell } from './PhoneShell';

/** 결제 인증을 마치고 돌아온 뒤의 크레딧 충전 결과. 돌아온 값으로 결제 승인을 한 번 요청한다 */
export function PaymentResultScreenPhone({ request }: { request: PaymentConfirmRequest }) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { mutate, isPending, data } = useMutation({
    mutationFn: () => confirmPayment(client, request),
    // 충전되면 상점 헤더의 보유 크레딧이 쓰는 내 정보(/users/me)를 다시 불러온다. 확인 중(202)은 아직 충전 전이다
    onSuccess: (result) => {
      if (result.status === 'DONE') void queryClient.invalidateQueries({ queryKey: userKeys.me, exact: true });
    },
  });
  // 결제 승인은 화면이 다시 그려져도 한 번만 보낸다. 서버도 같은 요청에는 충전 없이 저장된 결과로 응답한다
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    mutate();
  }, [mutate]);
  return (
    <PhoneShell>
      <header className="bg-[#faecc7] border-b-2 border-[#261608] p-2 flex items-center gap-3 shrink-0 font-pixel text-[#261608]">
        <h1 className="text-sm font-black">크레딧 충전 결과</h1>
      </header>
      <section className="flex-1 p-4 font-pixel text-[#261608]">
        {isPending && <p role="status" className="text-xs">결제를 확인하는 중…</p>}
        {data?.status === 'DONE' && <>
          <p role="status" className="text-xs mb-2">{data.chargedCredit.toLocaleString('ko-KR')} 크레딧을 충전했습니다.</p>
          <p className="text-xs">보유 크레딧 {data.creditBalance.toLocaleString('ko-KR')}</p>
        </>}
      </section>
    </PhoneShell>
  );
}
