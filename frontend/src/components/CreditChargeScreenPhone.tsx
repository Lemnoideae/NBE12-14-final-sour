import { ChevronLeft } from 'lucide-react';
import { CHARGE_AMOUNTS } from '../api/payments';
import { PhoneShell } from './PhoneShell';

const BUTTON = 'pixel-plaque plaque-wood min-h-11 min-w-11 px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-default';

/** 크레딧 충전. 충전 금액을 고른다 (1원 = 1크레딧, PaymentApiDocs) */
export function CreditChargeScreenPhone({ onBack }: { onBack: () => void }) {
    const backLabel = '상점으로';
    return (
        <PhoneShell>
            <header className="bg-[#faecc7] border-b-2 border-[#261608] p-2 flex items-center gap-3 shrink-0 font-pixel text-[#261608]">
                <button type="button" onClick={onBack} className={BUTTON} aria-label={`${backLabel} 돌아가기`}>
                    <ChevronLeft className="w-4 h-4 inline" aria-hidden="true" /> {backLabel}
                </button>
                <h1 className="text-sm font-black">크레딧 충전</h1>
            </header>
            <section aria-label="충전 금액" className="flex-1 p-4 font-pixel text-[#261608]">
                <p className="text-xs mb-3">충전할 금액을 고르세요. 1원 = 1크레딧</p>
                <div className="grid grid-cols-3 gap-2">
                    {CHARGE_AMOUNTS.map((amount) => (
                        <button key={amount} type="button" className={BUTTON}>{amount.toLocaleString('ko-KR')}원</button>
                    ))}
                </div>
            </section>
        </PhoneShell>
    );
}