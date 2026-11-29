#!/usr/bin/env python3
"""Cut the campus background-music downloads into seamless loops.

Usage: python3 -I scripts/bgm/cut-loops.py [--preview-dir DIR]

Reads the raw Suno downloads in soundfiles/bgm/ (git-ignored) and writes, under src/assets/bgm/:
  <phase>.mp3  one loop per CampusPhase (src/data/campusAmbience.ts), padded on both sides;
  loops.json   where the loop sits in each file, for AudioBufferSourceNode.loopStart / loopEnd.

Steps per track:
  1. Decode to 48 kHz stereo float.
  2. Take [start, end) from TRACKS: downbeats from Suno's beat analysis, a whole number of bars that skips
     the intro and stops before the outro.
  3. Nudge `end` by up to END_SEARCH_S so the beat onsets of the 2 bars after it line up with those after
     `start` (onset-envelope cross-correlation). Each analysed downbeat can be off by a few ms; this keeps the bar length steady
     across the wrap. When even the best match scores below MIN_REFINE_CORR (sparse or different material at the two
     ends), the analysed end is kept.
  4. Bake a one-beat equal-power crossfade into the loop head: the audio that followed `end` in the source
     fades out while the loop start fades in, so notes ringing at the wrap decay instead of being cut.
  5. Pad PAD_S on both sides with the loop's own wrap-around audio (its tail before, its head after). An MP3
     decoder that keeps or drops the encoder delay only shifts the whole file by a constant, so the loop
     points still land inside matching audio and the loop stays seamless.
  6. Linear gain to TARGET_LUFS integrated loudness over the loop, never pushing the true peak above
     PEAK_CEILING_DBTP. No compression, so the loop's dynamics are unchanged.
  7. Encode CBR MP3 (every browser decodes it; Ogg Opus is unreliable in Safari's decodeAudioData).
  8. Decode the result again and report the jump across the wrap against the file's typical
     sample-to-sample change.

--preview-dir writes <phase>-seam.wav there: the last PREVIEW_S before the wrap followed by the first
PREVIEW_S after it, for listening to the join.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / 'soundfiles' / 'bgm'
OUT_DIR = ROOT / 'src' / 'assets' / 'bgm'

SR = 48_000
CHANNELS = 2
PAD_S = 0.1  # > MP3 encoder delay plus decoder slack (about 0.035 s)
END_SEARCH_S = 0.04
MIN_REFINE_CORR = 0.5  # below this the onsets at start and end differ too much to trust the nudge
TARGET_LUFS = -23.0
PEAK_CEILING_DBTP = -1.0
BITRATE = '128k'
PREVIEW_S = 6.0

# start/end: downbeats (s) from mcp__suno__audio-analysis on 2026-11-29. Suno clip ids are the liked takes.
TRACKS = [
    {'phase': 'dawn', 'source': 'dawn-6d61afd3.mp3', 'sunoClipId': '6d61afd3-7e51-4312-b4f4-070103f7cd8d',
     'start': 16.71625, 'end': 135.61783, 'bars': 52, 'bpm': 104.7},
    {'phase': 'day', 'source': 'day-1f8b2892.mp3', 'sunoClipId': '1f8b2892-6749-4a1e-84f5-e762536c433d',
     'start': 14.41892, 'end': 142.42950, 'bars': 56, 'bpm': 105.0},
    {'phase': 'dusk', 'source': 'dusk-0c16ea4e.mp3', 'sunoClipId': '0c16ea4e-a5ab-43ed-a4b5-773d97e6f678',
     'start': 12.11906, 'end': 167.71502, 'bars': 68, 'bpm': 104.8},
    {'phase': 'night', 'source': 'night-4467197b.mp3', 'sunoClipId': '4467197b-bcde-4c96-bcab-5315254a8bd9',
     'start': 14.70110, 'end': 143.61527, 'bars': 56, 'bpm': 103.5},
]


def decode(path: Path) -> np.ndarray:
    """(samples, channels) float32 at SR."""
    raw = subprocess.run(
        ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', str(path),
         '-f', 'f32le', '-ac', str(CHANNELS), '-ar', str(SR), '-'],
        check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype='<f4').reshape(-1, CHANNELS).copy()


def encode_mp3(audio: np.ndarray, path: Path) -> None:
    subprocess.run(
        ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y',
         '-f', 'f32le', '-ar', str(SR), '-ac', str(CHANNELS), '-i', '-',
         '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', BITRATE, str(path)],
        input=audio.astype('<f4').tobytes(), check=True)


def write_wav(audio: np.ndarray, path: Path) -> None:
    subprocess.run(
        ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y',
         '-f', 'f32le', '-ar', str(SR), '-ac', str(CHANNELS), '-i', '-', '-c:a', 'pcm_s16le', str(path)],
        input=audio.astype('<f4').tobytes(), check=True)


def loudness(audio: np.ndarray) -> tuple[float, float]:
    """(integrated LUFS, true peak dBTP) from ffmpeg's EBU R128 meter."""
    log = subprocess.run(
        ['ffmpeg', '-hide_banner', '-nostats', '-f', 'f32le', '-ar', str(SR), '-ac', str(CHANNELS), '-i', '-',
         '-af', 'ebur128=peak=true', '-f', 'null', '-'],
        input=audio.astype('<f4').tobytes(), check=True, capture_output=True).stderr.decode()
    summary = log[log.rindex('Summary:'):]
    integrated = re.search(r'I:\s+(-?[\d.]+) LUFS', summary)
    peak = re.search(r'Peak:\s+(-?[\d.]+|-inf) dBFS', summary)
    if integrated is None or peak is None:
        raise RuntimeError(f'unexpected ebur128 summary:\n{summary}')
    return float(integrated.group(1)), float(peak.group(1))


def onset_envelope(mono: np.ndarray, hop: int = 240, n_fft: int = 1024) -> np.ndarray:
    """Spectral flux per hop (5 ms at 48 kHz)."""
    frames = 1 + (len(mono) - n_fft) // hop
    idx = np.arange(n_fft)[None, :] + hop * np.arange(frames)[:, None]
    mag = np.log1p(np.abs(np.fft.rfft(mono[idx] * np.hanning(n_fft), axis=1)))
    flux = np.maximum(np.diff(mag, axis=0), 0).sum(axis=1)
    return flux - flux.mean()


def refine_end(audio: np.ndarray, start: int, end: int, bpm: float) -> tuple[int, float, float]:
    """Shift `end` within ±END_SEARCH_S so the 2 bars after it best match the onsets of the 2 bars after `start`.

    The window is shorter when the source ends sooner (day's loop ends 7.5 s before the file does).
    Returns (end, normalized correlation at the analysed end, at the chosen end).
    """
    hop = 240
    search = int(END_SEARCH_S * SR)
    window = min(int(8 * 60 / bpm * SR), len(audio) - end - search)
    mono = audio.mean(axis=1)
    ref = onset_envelope(mono[start:start + window])
    seg = onset_envelope(mono[end - search:end + search + window])
    best_shift, best_score, base_score = 0, -np.inf, 0.0
    for lag in range(0, (2 * search) // hop + 1):
        cand = seg[lag:lag + len(ref)]
        score = float(np.dot(ref, cand) / (np.linalg.norm(ref) * np.linalg.norm(cand) + 1e-12))
        shift = lag * hop - search
        if shift == 0:
            base_score = score
        if score > best_score:
            best_shift, best_score = shift, score
    if best_score < MIN_REFINE_CORR:
        return end, base_score, best_score
    return end + best_shift, base_score, best_score


def build_loop(audio: np.ndarray, start: int, end: int, bpm: float) -> np.ndarray:
    fade = int(60 / bpm * SR)
    loop = audio[start:end].copy()
    t = (np.arange(fade) / fade)[:, None]
    loop[:fade] = loop[:fade] * np.sin(t * np.pi / 2) + audio[end:end + fade] * np.cos(t * np.pi / 2)
    return loop


def seam_jump(decoded: np.ndarray, loop_start: int, loop_end: int) -> tuple[float, float]:
    """(jump across the wrap, 99.9th percentile of |sample-to-sample change| inside the loop), max over channels."""
    jump = float(np.abs(decoded[loop_start] - decoded[loop_end - 1]).max())
    typical = float(np.percentile(np.abs(np.diff(decoded[loop_start:loop_end], axis=0)), 99.9))
    return jump, typical


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--preview-dir', type=Path)
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    pad = int(PAD_S * SR)
    manifest: dict[str, dict] = {}
    print(f"{'phase':6} {'bars':>4} {'loop_s':>8} {'end_shift_ms':>12} {'corr':>11} {'gain_dB':>7} "
          f"{'LUFS':>6} {'TP':>5} {'seam_jump':>9} {'p99.9':>6}")
    for track in TRACKS:
        audio = decode(RAW_DIR / track['source'])
        start = round(track['start'] * SR)
        analysed_end = round(track['end'] * SR)
        end, base_corr, best_corr = refine_end(audio, start, analysed_end, track['bpm'])

        loop = build_loop(audio, start, end, track['bpm'])
        integrated, peak = loudness(loop)
        gain_db = min(TARGET_LUFS - integrated, PEAK_CEILING_DBTP - peak)
        loop *= 10 ** (gain_db / 20)
        padded = np.concatenate([loop[-pad:], loop, loop[:pad]])

        out = OUT_DIR / f"{track['phase']}.mp3"
        encode_mp3(padded, out)

        decoded = decode(out)
        loop_start, loop_end = pad, pad + len(loop)
        if abs(len(decoded) - len(padded)) > 1152:
            print(f"{track['phase']}: decoded length {len(decoded)} != written {len(padded)}", file=sys.stderr)
            return 1
        jump, typical = seam_jump(decoded, loop_start, loop_end)
        out_lufs, out_peak = loudness(decoded[loop_start:loop_end])
        print(f"{track['phase']:6} {track['bars']:>4} {len(loop) / SR:>8.3f} {(end - analysed_end) / SR * 1000:>+12.1f} "
              f"{base_corr:>5.2f}->{best_corr:<5.2f} {gain_db:>+7.2f} {out_lufs:>6.1f} {out_peak:>5.1f} "
              f"{jump:>9.4f} {typical:>6.4f}")

        manifest[track['phase']] = {
            'file': out.name,
            'loopStartS': round(loop_start / SR, 6),
            'loopEndS': round(loop_end / SR, 6),
            'bars': track['bars'],
            'bpm': track['bpm'],
            'sunoClipId': track['sunoClipId'],
            'sourceLoopS': [round(start / SR, 5), round(end / SR, 5)],
        }
        if args.preview_dir:
            args.preview_dir.mkdir(parents=True, exist_ok=True)
            n = int(PREVIEW_S * SR)
            write_wav(np.concatenate([decoded[loop_end - n:loop_end], decoded[loop_start:loop_start + n]]),
                      args.preview_dir / f"{track['phase']}-seam.wav")

    (OUT_DIR / 'loops.json').write_text(json.dumps(manifest, indent=2) + '\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())
