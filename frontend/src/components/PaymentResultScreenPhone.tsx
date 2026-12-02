import { useEffect, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useApiClient } from '../api/ApiProvider';
import { confirmPayment, type PaymentConfirmRequest } from '../api/payments';
import { PhoneShell } from './PhoneShell';

/** 결제 인증을 마치고 돌아온 뒤의 크레딧 충전 결과. 돌아온 값으로 결제 승인을 한 번 요청한다 */
export function PaymentResultScreenPhone({ request }: { request: PaymentConfirmRequest }) {
  const client = useApiClient();
  const { mutate, isPending } = useMutation({ mutationFn: () => confirmPayment(client, request) });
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
      </section>
    </PhoneShell>
  );
}
