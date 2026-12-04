const BUTTON = 'pixel-plaque plaque-wood min-h-11 min-w-11 px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-default';

export function LookupToggle({ open, onToggle, controls }: { open: boolean; onToggle: () => void; controls: string }) {
  return <button type="button" className={`${BUTTON} self-start`} aria-expanded={open} aria-controls={controls} onClick={onToggle}>
    <span aria-hidden="true">{open ? '▾' : '▸'} </span>번호로 찾기
  </button>;
}
