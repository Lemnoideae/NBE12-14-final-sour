import { useEffect, useId, useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { effectSecondsLeft } from '../api/items';
import { drinkArt } from '../data/campusItemArt';
import type { ItemShopView } from '../hooks/useItemShop';

/** Only this leaf ticks. The whole game and its queries do not re-render once per second. */
export function ActiveItemEffect({ shop }: { shop: ItemShopView }) {
  const id = useId();
  const [now, setNow] = useState(() => ({ wall: Date.now(), elapsed: performance.now() }));
  useEffect(() => shop.registerEffectPanel(), [shop.registerEffectPanel]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow({ wall: Date.now(), elapsed: performance.now() }), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = effectSecondsLeft(shop.effect, now.elapsed);
  const countdown = shop.effectNextRefreshAt === null ? 0 : Math.max(0, Math.ceil((shop.effectNextRefreshAt - Date.now()) / 1000));
  const effect = shop.effect?.effect;
  const item = effect && shop.items.find((candidate) => candidate.id === effect.itemId);
  const art = item ? drinkArt(item) : undefined;
  let refreshText = `3초마다 갱신 (${countdown}s)`;
  if (shop.effectFetching) refreshText = '갱신 중…';
  if (shop.effectRefreshPaused) refreshText = '구매 확인 중 갱신 멈춤';
  return (
    <section aria-labelledby={id} className="rpg-box p-2 font-pixel text-xs text-[#8b5327] flex flex-col gap-1">
      <div className="flex justify-between items-start gap-2">
        <h2 id={id} className="font-black text-[#261608] flex items-center gap-1"><Sparkles aria-hidden="true" size={16} />활성 효과 상세</h2>
        <div className="flex flex-col items-end">
          <button type="button" onClick={shop.reloadEffect} aria-disabled={shop.effectFetching} className="pixel-plaque plaque-parchment min-h-11 px-2 font-bold cursor-pointer flex items-center gap-1"><RefreshCw aria-hidden="true" size={16} />새로 고침</button>
          <span aria-live="off" className="text-[10px]">{refreshText}</span>
        </div>
      </div>
      {shop.effectChecking && <p role="status">적용 효과를 확인하는 중…</p>}
      {shop.effectNotice && <p role="status">{shop.effectNotice}</p>}
      {shop.effect && (effect && seconds > 0 ? (
        <p key={`${effect.itemId}:${effect.expiredAt}`} className="flex items-center gap-1">{art && <img src={art} alt="" aria-hidden="true" width={24} height={24} className="pixelated shrink-0" />}<span>{effect.name ?? '아이템 효과'} · 서버 배율 ×{effect.multiplier} · <span role="timer" aria-live="off">{seconds}초 남음</span></span></p>
      ) : <p key={effect ? `${effect.itemId}:${effect.expiredAt}:expired` : 'none'}>{effect ? '효과 시간이 끝났습니다. 서버 상태를 다시 확인할 수 있습니다.' : '활성 효과 없음'}</p>)}
      <p className="text-[10px]">최종 배율과 점수는 클릭 전송 시점에 서버가 확정합니다.</p>
    </section>
  );
}
