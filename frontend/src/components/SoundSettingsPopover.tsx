import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Clock, Moon, Sun, Sunrise, Sunset, Volume2, VolumeX } from 'lucide-react';
import { BGM_OPTIONS } from '../data/bgmTracks';
import { useSoundSettings } from '../hooks/useSoundSettings';
import { isAudible } from '../utils/audioSettings';
import { soundManager } from '../utils/sound';

// Keep presentation icons here so bgmTracks.ts has no React or lucide dependency.
const icons = { auto: Clock, dawn: Sunrise, day: Sun, dusk: Sunset, night: Moon };

type Sound = NonNullable<ReturnType<typeof useSoundSettings>>;

function Channel({ name, channel, sound }: { name: string; channel: 'bgm' | 'sfx'; sound: Sound }) {
  const setting = sound.settings[channel];
  const percent = Math.round(setting.volume * 100);
  const muted = !isAudible(setting);
  const range = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const node = range.current;
    if (!node || channel !== 'sfx') return;
    // React onChange fires for each input; native change previews once when the adjustment is committed.
    const preview = () => soundManager.playTapSound();
    node.addEventListener('change', preview);
    return () => node.removeEventListener('change', preview);
  }, [channel]);
  return <div className="flex items-center gap-2">
    <span className="shrink-0 font-bold">{name}</span>
    <button
      type="button"
      autoFocus={channel === 'sfx'}
      aria-label={`${name} 음소거`}
      aria-pressed={muted}
      onClick={() => sound.toggleMute(channel)}
      className="pixel-plaque plaque-parchment p-1 cursor-pointer"
    >
      {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
    </button>
    <input
      ref={range}
      type="range"
      min="0"
      max="100"
      step="5"
      aria-label={`${name} 음량`}
      aria-valuetext={`${percent}%`}
      value={percent}
      onInput={(event) => sound.setVolume(channel, Number(event.currentTarget.value) / 100)}
      className="min-w-0 flex-1 accent-[#261608]"
    />
    <span className="w-9 text-right tabular-nums">{percent}%</span>
  </div>;
}

/** Non-modal controls for the shared music and sound-effects settings. */
export function SoundSettingsPopover({ id, sound, onEscape }: { id: string; sound: Sound; onEscape: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const group = useId();
  const selected = BGM_OPTIONS.find((option) => option.value === sound.settings.bgmSelection)!;
  const phase = BGM_OPTIONS.find((option) => option.value === sound.bgmPhase)!;
  const Icon = icons[selected.value];
  return <div id={id} role="dialog" aria-label="소리 설정" className="plaque-parchment border-[3px] border-[#261608] select-none text-[#261608] p-3 text-xs font-pixel flex flex-col gap-3" style={{ width: 'min(280px, calc(100vw - 16px))', overscrollBehavior: 'contain' }}
    onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}
    onKeyDown={(event) => {
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        if (expanded) {
          setExpanded(false);
        } else {
          onEscape();
        }
      }
    }}>
    <Channel name="효과음" channel="sfx" sound={sound} />
    <Channel name="배경음" channel="bgm" sound={sound} />
    <div>
      <div className="font-bold mb-1">배경음 선택</div>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="pixel-plaque plaque-parchment w-full p-1.5 flex items-center gap-2 text-left cursor-pointer"
      >
        <Icon size={16} aria-hidden="true" />
        <span className="flex-1">
          {selected.label}{selected.value === 'auto' ? ` · 지금 ${phase.label}` : ''}
        </span>
        {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {expanded && <fieldset className="mt-1 flex flex-col gap-1">
        <legend className="sr-only">배경음 선택</legend>
        {BGM_OPTIONS.map((option) => {
          const OptionIcon = icons[option.value];
          return <label
            key={option.value}
            className="flex items-center gap-2 px-1 py-0.5 cursor-pointer"
            onClick={(event) => {
              // Only pointer clicks close; Space and arrow-generated clicks have detail 0.
              if (event.detail > 0) {
                sound.setBgmSelection(option.value);
                setExpanded(false);
              }
            }}
          >
            <input
              type="radio"
              name={group}
              value={option.value}
              aria-label={option.label}
              checked={selected.value === option.value}
              className="accent-[#261608]"
              onChange={() => sound.setBgmSelection(option.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  sound.setBgmSelection(option.value);
                  setExpanded(false);
                }
              }}
            />
            <OptionIcon size={16} aria-hidden="true" />
            <span className="flex-1">{option.label}</span>
            {selected.value === option.value && <Check size={16} aria-hidden="true" />}
          </label>;
        })}
      </fieldset>}
    </div>
  </div>;
}
