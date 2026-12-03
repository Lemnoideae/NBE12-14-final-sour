import { useEffect, useId, useLayoutEffect, useRef, useState, type SubmitEvent } from 'react';
import { LockKeyhole, Package } from 'lucide-react';
import type { ShopItem } from '../api/items';
import { drinkArt, logoArt } from '../data/campusItemArt.ts';
import type { ItemShopView } from '../hooks/useItemShop';
import { ActiveItemEffect } from './ActiveItemEffect';
import { CampusItemSprite } from './CampusItemArt.tsx';

/** 기여도 물약과 크레딧 로고 변경권만 판다. 둘 다 같은 구매 API를 쓴다 */
const LOGO_TYPES: ReadonlySet<ShopItem['type']> = new Set(['LOGO_UNIVERSITY', 'LOGO_DEPARTMENT', 'LOGO_PROFILE']);
const supported = (item: ShopItem) => (item.payType === 'CONTRIBUTION' && item.type === 'MULTIPLIER')
  || (item.payType === 'CREDIT' && LOGO_TYPES.has(item.type));

function PurchaseDialog({ item, shop, onClose, onOpenCreditCharge }: { item: ShopItem; shop: ItemShopView; onClose: () => void; onOpenCreditCharge?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const helpId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    cancelRef.current?.focus();
    return () => dialog.close();
  }, []);
  const reason = shop.disabledReason(item);
  const logo = item.payType === 'CREDIT';
  // 로고 상품은 고른 이미지를 함께 보낸다 (PNG·JPG·WEBP, 5MB 이하는 서버가 검사한다)
  const [logoImage, setLogoImage] = useState<File | null>(null);
  // 고른 이미지 미리보기. 서버에 보내지 않고 브라우저 임시 주소로 보여 주며, 바뀌거나 창이 닫히면 주소를 해제한다
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!logoImage) { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(logoImage);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [logoImage]);
  const submit = (event: SubmitEvent<HTMLFormElement>) => { event.preventDefault(); shop.purchase(item.id, logoImage ?? undefined); };
  return (
    <dialog ref={ref} aria-labelledby={titleId} aria-describedby={helpId} onClose={onClose} className="item-purchase-dialog rpg-box p-4 bg-[#fffbeb] text-[#261608] font-pixel">
      <h2 id={titleId} className="text-sm font-black">구매 확인 · {item.name}</h2>
      <p className="mt-2 text-xs">{item.content}</p>
      {item.payType === 'CREDIT'
        ? <p id={helpId} className="my-3 text-xs font-bold">비용 {item.price.toLocaleString('ko-KR')} 크레딧.</p>
        : <p id={helpId} className="my-3 text-xs font-bold">
          비용 {item.price.toLocaleString('ko-KR')}점 · 보유 기여도 {shop.balance?.toLocaleString('ko-KR') ?? '—'}점.
          {shop.balance !== null && shop.balance >= item.price && ` 구매 후 ${(shop.balance - item.price).toLocaleString('ko-KR')}점.`}
          {' '}기존 효과는 교체되며 클리커 레벨과 학교·학과 점수는 유지됩니다.
        </p>}
      {logo && <label className="block text-xs font-bold mb-3">로고 이미지
        <input type="file" accept="image/png,image/jpeg,image/webp" className="block mt-1 text-xs"
          onChange={(event) => setLogoImage(event.target.files?.[0] ?? null)} />
      </label>}
      {previewUrl && <img src={previewUrl} alt="고른 로고 미리보기" className="w-16 h-16 object-contain border-2 border-[#261608] bg-white mb-3" />}
      {reason && <p role="status" className="text-xs mb-2">{reason}</p>}
      {shop.error && <p role="alert" className="text-xs text-[#b91c1c] mb-2">{shop.error}</p>}
      {logo && shop.creditShortage && onOpenCreditCharge && <button type="button" onClick={onOpenCreditCharge}
        className="pixel-plaque plaque-yellow min-h-12 px-3 mb-2 text-xs font-bold cursor-pointer">크레딧 충전</button>}
      {shop.reconcile && <button type="button" onClick={shop.reconcile} className="pixel-plaque plaque-yellow min-h-12 px-3 mb-2 text-xs font-bold cursor-pointer">구매 결과 서버 확인</button>}
      <div className="grid grid-cols-2 gap-2">
        <form method="dialog"><button ref={cancelRef} type="submit" className="pixel-plaque plaque-parchment min-h-12 w-full px-2 text-xs font-bold cursor-pointer">취소</button></form>
        <form method="post" action={`/api/v1/items/${item.id}/purchase`} onSubmit={submit} aria-busy={shop.pending}>
          <button type="submit" disabled={reason !== null || (logo && !logoImage)} className="pixel-plaque plaque-green min-h-12 w-full px-2 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
            {shop.pending ? '요청 중…' : logo ? `${item.price.toLocaleString('ko-KR')} 크레딧으로 구매` : `${item.price.toLocaleString('ko-KR')}점 구매 및 사용`}
          </button>
        </form>
      </div>
      {shop.pending && <p role="status" className="mt-2 text-xs">닫아도 전송된 구매는 취소되지 않습니다. 결과를 확인하는 동안 클릭·구매·강화를 잠시 멈춥니다.</p>}
    </dialog>
  );
}

/** API-only shelf. The existing mock shelf and image-change preview remain untouched in mock mode. */
export function ApiItemShop({ shop, onConfirmationChange, onOpenCreditCharge }: {
  shop: ItemShopView; onConfirmationChange?: (confirming: boolean) => void;
  /** 로고 구매가 크레딧 부족으로 거절되면 구매 창에서 충전 화면으로 보낸다 (상점 헤더의 크레딧 충전과 같음) */
  onOpenCreditCharge?: () => void;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = shop.items.find((item) => item.id === selectedId) ?? null;
  const confirming = selected !== null;
  useLayoutEffect(() => {
    if (confirming) return shop.pauseEffectRefresh();
  }, [confirming, shop.pauseEffectRefresh]);
  useLayoutEffect(() => {
    if (!confirming) return;
    onConfirmationChange?.(true);
    return () => onConfirmationChange?.(false);
  }, [confirming, onConfirmationChange]);
  useEffect(() => { if (shop.receipt) setSelectedId(null); }, [shop.receipt]);
  useEffect(() => {
    if (selectedId !== null && !shop.items.some((item) => item.id === selectedId)) setSelectedId(null);
  }, [selectedId, shop.items]);
  return (
    <section aria-label="서버 아이템 상점" className="flex flex-col gap-3">
      <ActiveItemEffect shop={shop} />
      <h2 className="font-pixel text-xs font-black text-[#fef3c7]">아이템 진열대</h2>
      {shop.catalogNotice && <div className="rpg-box p-2 text-xs font-pixel text-[#8b5327]">
        <p role="status">{shop.catalogNotice}</p>
        <button type="button" onClick={shop.reloadCatalog} className="pixel-plaque plaque-parchment min-h-12 px-3 mt-2 font-bold cursor-pointer">아이템 목록 다시 조회</button>
      </div>}
      {shop.status && <p role="status" className="rpg-box p-2 text-xs font-pixel text-[#8b5327]">{shop.status}</p>}
      {!selected && shop.error && <p role="alert" className="rpg-box p-2 text-xs font-pixel text-[#b91c1c]">{shop.error}</p>}
      {!selected && shop.reconcile && <button type="button" onClick={shop.reconcile} className="pixel-plaque plaque-yellow min-h-12 px-3 text-xs font-pixel font-bold cursor-pointer">구매 결과 서버 확인</button>}
      <div className="grid grid-cols-2 gap-2">
        {shop.items.map((item) => {
          const unavailable = !supported(item);
          const art = drinkArt(item) ?? logoArt(item);
          const Fallback = unavailable ? LockKeyhole : Package;
          return <button key={item.id} type="button" disabled={unavailable} onClick={() => setSelectedId(item.id)}
            aria-label={`${item.name} ${unavailable ? '구매 준비 중' : '구매 선택'}`}
            className="game-shelf-card text-left bg-[#fdf5df] border-3 border-[#261608] shadow-[2px_2px_0px_#261608] p-2 font-pixel cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed min-h-24">
            <span className="contents game-shelf-card-body">
              <span className="game-shelf-api-icon inline-grid place-items-center">
                {art ? <CampusItemSprite src={art} size={24} /> : <Fallback size={24} aria-hidden="true" className="text-[#8b5327]" />}
              </span>
              <span className="contents game-shelf-card-copy">
                <span className="game-shelf-card-name block text-xs font-black break-words">{item.name}</span>
                <span className="game-shelf-card-description block text-[10px] text-[#8b5327] my-1 break-words">{item.content}</span>
              </span>
            </span>
            <span className="contents game-shelf-api-details">
              <span className="block text-[10px] font-bold">{item.price.toLocaleString('ko-KR')}{item.payType === 'CREDIT' ? ' 크레딧' : '점'}</span>
              {item.durationSeconds !== null && <span className="block text-[10px]">지속 {item.durationSeconds}초</span>}
              {unavailable && <span className="block text-[10px]">지원 준비 중</span>}
            </span>
          </button>;
        })}
      </div>
      {selected && <PurchaseDialog item={selected} shop={shop} onClose={() => setSelectedId(null)} onOpenCreditCharge={onOpenCreditCharge} />}
    </section>
  );
}
