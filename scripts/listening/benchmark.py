"""Windows process counters for benchmark.mjs. No change to desktop settings."""
import ctypes as ct
from ctypes.wintypes import DWORD, HANDLE
import hashlib
import json
import os
from pathlib import Path
import platform
from statistics import median
import subprocess
import sys
import tempfile
import time
import wave

import psutil


class Counters(ct.Structure):
    _fields_ = [('size', DWORD), ('faults', DWORD), ('peak', ct.c_size_t),
                ('working_set', ct.c_size_t), ('pool_and_pagefile', ct.c_size_t * 6)]


def counters(process):
    # CPython retains the Windows process handle until Popen is released.
    # Read the kernel's high-water mark, even for an extremely short process.
    handle = HANDLE(int(process._handle))
    start, end, kernel, user = (ct.c_int64() for _ in range(4))
    memory = Counters()
    if not ct.windll.kernel32.GetProcessTimes(handle, ct.byref(start), ct.byref(end),
                                             ct.byref(kernel), ct.byref(user)):
        raise ct.WinError()
    if not ct.windll.psapi.GetProcessMemoryInfo(handle, ct.byref(memory), ct.sizeof(memory)):
        raise ct.WinError()
    return dict(wallMs=(end.value - start.value) / 10000,
                cpuMs=(kernel.value + user.value) / 10000,
                peakMiB=memory.peak / 2**20)


def measure(command, cache, expected, observe=False):
    # The sampled sum is separate from the exact per-process high water.
    # Do not sum peaks from different points in time.
    peak = 0
    with tempfile.TemporaryFile(dir=cache.parent) as log:
        with subprocess.Popen(command, env={**os.environ, 'RG_STUDIO_CACHE': str(cache)},
                              stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                              creationflags=subprocess.CREATE_NO_WINDOW) as child:
            if observe:
                host = psutil.Process(child.pid)
                deadline = time.monotonic() + 300
                while child.poll() is None:
                    try:
                        rss = host.memory_info().rss
                        for worker in host.children():
                            rss += worker.memory_info().rss
                        peak = max(peak, rss)
                    except psutil.NoSuchProcess:
                        pass
                    if time.monotonic() > deadline:
                        for worker in host.children():
                            worker.kill()
                        child.kill()
                        raise TimeoutError('Studio export timed out')
                    time.sleep(.005)
            else:
                try:
                    child.wait(timeout=300)
                except subprocess.TimeoutExpired:
                    child.kill()
                    raise
            stats = counters(child)
            if observe:
                stats['sampledTreeMiB'] = max(stats['peakMiB'], peak / 2**20)
            log.seek(0)
            response = log.read()
            if child.returncode or expected not in response:
                raise RuntimeError(f'{command[0]} returned {child.returncode}: {response[-1500:]}')
    return stats


def digest(path, frames):
    with wave.open(str(path), 'rb') as wav:
        actual = wav.getframerate(), wav.getnchannels(), wav.getsampwidth(), wav.getnframes()
        if actual != (48000, 2, 3, frames) or path.stat().st_size != frames*6 + 44:
            raise ValueError(f'Invalid PCM metadata {actual}')
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def summary(stats):
    wall = [row['wallMs'] for row in stats]
    return dict(wallMs=round(median(wall), 2), wallRangeMs=[round(min(wall), 2), round(max(wall), 2)],
                cpuMs=round(median(row['cpuMs'] for row in stats), 2),
                **{name: round(max(row[name] for row in stats), 2)
                   for name in stats[0] if name.endswith('MiB')})


def benchmark(task):
    work = Path(task['work'])
    frames, key = task['frames'], task['cacheKey']
    hashes = set()
    sizes = set()
    direct, cold, warm = [], [], []
    cmd = [task['node'], 'renderer/cli.ts', 'audio', task['source'], '--soundtrack', 'studio', '--out']
    for _ in range(task['repeats']):
        with tempfile.TemporaryDirectory(dir=work) as dirname:
            folder = Path(dirname)
            cache = folder / 'cache'
            cache.mkdir()
            # Place the unmodified score beside the direct worker's output.
            # No re-encoding or solver invocation in any timed path.
            for name in ('score.json', 'poses.f32'):
                (folder / name).write_bytes((work / name).read_bytes())
            direct.append(measure([task['worker'], folder], cache, b'MASTER '))
            if any(cache.iterdir()):
                raise ValueError('Cold run requires an empty Studio cache')
            cold.append(measure([*cmd, folder / 'cold.wav'], cache, b'ready', observe=True))
            pcm, side = cache / (key + '.wav'), cache / (key + '.json')

            def fingerprint():
                if set(cache.iterdir()) != {pcm, side}:
                    raise ValueError('Unexpected cache files or unfinished work')
                return [(p.stat().st_mtime_ns, p.stat().st_size, p.stat().st_ino) for p in (pcm, side)]

            before = fingerprint()
            warm.append(measure([*cmd, folder / 'warm.wav'], cache, b'cached'))
            if before != fingerprint():
                raise ValueError('Warm export replaced a cache entry')
            receipt = json.loads(side.read_text(encoding='utf-8'))
            if receipt['key'] != key or receipt['track'] != 'studio':
                raise ValueError('Unexpected cache identity')
            hashes.add(receipt['sha256'])
            hashes.update(digest(file, frames) for file in (
                folder / 'track.wav', folder / 'cold.wav', folder / 'warm.wav', pcm))
            if len(hashes) != 1:
                raise ValueError('Inconsistent PCM across worker, cold, warm, cache or repeated runs')
            sizes.add(pcm.stat().st_size + side.stat().st_size)
    if len(sizes) != 1:
        raise ValueError('Cache sizes changed between trials')
    return dict(python=platform.python_version(), psutil=psutil.__version__, sha256=hashes.pop(),
                warmVerified=True, cacheBytes=sizes.pop(), worker=summary(direct),
                cold=summary(cold), warm=summary(warm))


if __name__ == '__main__':
    print(json.dumps(benchmark(json.load(sys.stdin.buffer))))
