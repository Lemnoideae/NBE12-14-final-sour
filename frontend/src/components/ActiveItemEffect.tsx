import { useContext, useEffect, useId, useState } from 'react';
import { LibraryEffectContext } from './LibraryBonusContext';
import { Sparkles } from 'lucide-react';
import { effectSecondsLeft } from '../api/items';
import { drinkArt } from '../data/campusItemArt';
import type { ItemShopView } from '../hooks/useItemShop';

/** Only this leaf ticks. The whole game and its queries do not re-render once per second. */
export function ActiveItemEffect({ shop }: { shop: ItemShopView }) {
  const id = useId();
  const library = useContext(LibraryEffectContext);
  const [now, setNow] = useState(() => ({ wall: Date.now(), elapsed: performance.now() }));
  useEffect(() => shop.registerEffectPanel(), [shop.registerEffectPanel]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow({ wall: Date.now(), elapsed: performance.now() }), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = effectSecondsLeft(shop.effect, now.elapsed);
  const effect = shop.effect?.effect;
  const item = effect && shop.items.find((candidate) => candidate.id === effect.itemId);
  const art = item ? drinkArt(item) : undefined;
  return (
    <section aria-labelledby={id} className="rpg-box p-2 font-pixel text-xs text-[#8b5327] flex flex-col gap-1">
      <h2 id={id} className="font-black text-[#261608] flex items-center gap-1"><Sparkles aria-hidden="true" size={16} />적용 중인 아이템</h2>
      {shop.effectChecking && <p role="status">적용 효과를 확인하는 중…</p>}
      {shop.effectNotice && <p role="status">{shop.effectNotice}</p>}
      {shop.effect && (effect && seconds > 0 ? (
        <p key={`${effect.itemId}:${effect.expiredAt}`} className="flex items-center gap-1">{art && <img src={art} alt="" aria-hidden="true" width={24} height={24} className="pixelated shrink-0" />}<span>{effect.name ?? '아이템 효과'} · 서버 배율 ×{effect.multiplier} · <span role="timer" aria-live="off">{seconds}초 남음</span></span></p>
      ) : <p key={effect ? `${effect.itemId}:${effect.expiredAt}:expired` : 'none'}>{effect ? '효과 시간이 끝났습니다. 서버 상태를 다시 확인할 수 있습니다.' : '적용 중인 아이템이 없어요.'}</p>)}
      {library && <p data-testid="active-library-bonus">{library.kind === 'confirmed'
        ? `📚 도서관 보너스 적용 · 최종 배율 ×${library.multiplier}` : '📚 도서관 보너스 적용 예정'}</p>}
    </section>
  );
}
