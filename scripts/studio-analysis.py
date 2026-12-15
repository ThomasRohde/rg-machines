"""Offline audio QA. Analysis only, never a dependency of Studio playback.
Usage: python scripts/studio-analysis.py output/studio/pass0 [--sheet]
"""
import argparse
import hashlib
import json
import warnings
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly
from PIL import Image, ImageDraw

RATE = 48000
# Contact-only sections exclude the much louder strikes at either end.
SECTIONS = {'wood-cc0': (1.45, 2.85), 'glass': (.85, 4.26), 'steel': (.85, 4.26),
            'funnel': (1.12, 4.3), 'toy': (.52, 2.27), 'cascade': (.38, 1.33),
            'striker': (.22, .68), 'water': (.58, 2.35), 'wind': (.2, 1.88)}


def db(x):
    return 20 * np.log10(np.maximum(1e-8, x))


def read(path):
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', wavfile.WavFileWarning)
        sr, raw = wavfile.read(path)
    assert sr == RATE and raw.ndim == 2 and raw.shape[1] == 2
    return raw.astype(float) / 2**(raw.dtype.itemsize * 8 - 1)


def spectrum(mono):
    frames = np.lib.stride_tricks.sliding_window_view(mono, 2048)[::240]
    return np.abs(np.fft.rfft(frames * np.hanning(2048), axis=1))**2


def character(mono):
    power = spectrum(mono)
    freqs = np.fft.rfftfreq(2048, 1 / RATE)
    energy = power.mean(axis=0)
    share = energy / max(energy.sum(), 1e-15)
    centroid = (freqs * share).sum()
    dominant = np.argsort(share)[-1:-5:-1]
    bands = [0, 250, 600, 1500, 3500, 8000, 18000, 24001]
    envelope = np.sqrt(np.mean(mono[:len(mono) // 240 * 240].reshape(-1, 240)**2, axis=1))
    # Compare local fluctuations without treating the acceleration ramp as flutter.
    running = np.convolve(envelope, np.ones(21) / 21, 'same')
    flutter = np.std(envelope[10:-10] / np.maximum(1e-7, running[10:-10]))
    return dict(centroidHz=round(float(centroid)), dominantHz=[int(round(f)) for f in freqs[dominant]],
                peakBinPercent=round(float(100*share.max()), 2),
                bandsPercent=[round(float(100*share[(freqs >= x) & (freqs < y)].sum()), 2) for x, y in zip(bands, bands[1:])],
                crestDb=round(float(db(abs(mono).max() / max(np.sqrt((mono**2).mean()), 1e-9))), 2),
                envelopeDeviation=round(float(flutter), 4))


def measure(path):
    pcm = read(path)
    mono = pcm.mean(axis=1)
    key = path.stem
    a, b = SECTIONS.get(key, (0, len(mono) / RATE))
    sample = mono[round(a*RATE):round(b*RATE)]
    section = character(sample)
    peak = float(abs(pcm).max())
    truepeak = float(np.max(np.abs(resample_poly(pcm, 4, 1, axis=0))))
    diff = np.abs(np.diff(pcm, axis=0)).max(axis=1)
    # Isolated discontinuity candidates: large slope with no nearby transient
    # energy on either side. Report candidates, never erase short attacks.
    j = np.flatnonzero(diff > .075)
    outliers = [int(i) for i in j if 48 < i < len(diff)-48 and
                diff[i] > 8 * max(diff[i-48:i-2].max(), diff[i+3:i+48].max())]
    blocks = mono[:len(mono)//2400*2400].reshape(-1, 2400)
    active = blocks[np.max(np.abs(blocks), axis=1) > .003]
    # Compare 50 ms blocks well above the 24-bit dither floor.
    hashes = [hashlib.sha256(np.round(x, 4).tobytes()).hexdigest() for x in active]
    floor = np.percentile(db(np.sqrt(np.mean(blocks**2, axis=1))), 5)
    result = dict(name=key, frames=len(pcm), peakDbfs=round(float(db(peak)), 3),
                  interpolatedPeakDb=round(float(db(truepeak)), 3), dc=float(abs(pcm.mean(axis=0)).max()),
                  noiseAndRestP05Db=round(float(floor), 2), stereo=round(float(np.corrcoef(pcm.T)[0, 1]), 4),
                  maxStep=round(float(diff.max()), 5), isolatedSteps=outliers[:32],
                  edges=round(float(np.max(abs(pcm[[0, -1]]))), 7),
                  duplicateBlocks=len(hashes)-len(set(hashes)), sectionSeconds=[a, b], section=section)
    return result


def sheet(paths, dest):
    w, h = 1040, 191
    page = Image.new('RGB', (w+160, h*len(paths)), '#11141a')
    draw = ImageDraw.Draw(page)
    for i, path in enumerate(paths):
        wave = read(path).mean(axis=1)
        power = spectrum(wave).T
        ys = (np.geomspace(15000, 70, 120)*2048/RATE).astype(int)
        xs = np.linspace(0, power.shape[1]-1, w).astype(int)
        values = power[ys][:, xs]
        lum = np.clip(1+db(np.sqrt(values / max(power.max(), 1e-10)))/68, 0, 1)
        rgb = np.stack((14+241*lum**1.5, 23+187*lum, 36+121*np.sin(lum*np.pi)), axis=2)
        top = h*i
        page.paste(Image.fromarray(rgb.astype(np.uint8)), (153, top+53))
        draw.text((10, top+13), path.stem, fill='#f4bf55')
        draw.text((10, top+30), f'{len(wave)/RATE:.2f} seconds', fill='#edeff2')
        for freq in [100, 500, 2000, 10000]:
            j = round(119*np.log(15000/freq)/np.log(15000/70))
            draw.text((70, top+46+j), f'{freq} Hz', fill='#9aafbd')
        normalized = wave / max(abs(wave).max(), 1e-9)
        for k, block in enumerate(np.array_split(normalized, w)):
            draw.line((153+k, top+26-23*block.max(), 153+k, top+26-23*block.min()), '#84daba')
    page.save(dest)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--sheet', action='store_true')
    parser.add_argument('--reference', type=Path)
    parser.add_argument('--out', type=Path)
    args = parser.parse_args()
    paths = sorted(args.folder.glob('*.wav'))
    if args.reference:
        paths.append(args.reference)
    assert paths
    rows = [measure(path) for path in paths]
    output = args.out or args.folder / 'analysis.json'
    output.write_text(json.dumps(rows, indent=2, allow_nan=False)+'\n', encoding='utf8')
    for r in rows:
        s = r['section']
        print(f"{r['name']:16s} {r['interpolatedPeakDb']:5.1f}tp {s['centroidHz']:5d}Hz "
              f"flutter {s['envelopeDeviation']:.2f} strongest {s['peakBinPercent']:4.1f}% "
              f"at {s['dominantHz'][0]:5d} | {s['bandsPercent']}")
    if args.sheet:
        sheet([p for p in paths if p.stem in SECTIONS], output.with_suffix('.png'))


if __name__ == '__main__':
    main()
