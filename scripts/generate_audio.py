"""Generate high-quality Japanese Neural TTS MP3 files (normal + slow) for all sentences in data.js.

Uses Microsoft Edge Neural Japanese voice:
  - Normal: ja-JP-NanamiNeural (rate +0%)
  - Slow:   ja-JP-NanamiNeural (rate -28%)

Usage:
  python scripts/generate_audio.py          # generate missing files only
  python scripts/generate_audio.py --force  # regenerate all files
"""

import argparse
import asyncio
import json
import subprocess
import sys
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "audio"

JA_VOICE = "ja-JP-NanamiNeural"
NORMAL_RATE = "+0%"
SLOW_RATE = "-28%"

CONCURRENCY = 4
MAX_RETRIES = 4


def load_data():
    cmd = [
        "node",
        "-e",
        "global.window={};require('./data.js');console.log(JSON.stringify(window.APP_DATA));",
    ]
    out = subprocess.check_output(cmd, cwd=str(ROOT), text=True, encoding="utf-8")
    return json.loads(out)


async def synth_one(sem, text, voice, rate, out_path, force=False):
    if out_path.exists() and out_path.stat().st_size > 1000 and not force:
        return "skip"
    async with sem:
        for attempt in range(1, MAX_RETRIES + 1):
            try:
                comm = edge_tts.Communicate(text=text, voice=voice, rate=rate)
                await asyncio.wait_for(comm.save(str(out_path)), timeout=20)
                if out_path.exists() and out_path.stat().st_size > 500:
                    return "ok"
            except Exception as exc:
                if attempt == MAX_RETRIES:
                    print(f"[FAIL] {out_path.name}: {exc}", file=sys.stderr)
                    return "fail"
                await asyncio.sleep(attempt * 2)
    return "fail"


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true", help="Regenerate all MP3 files")
    args = parser.parse_args()

    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    data = load_data()

    jobs = []
    for sent in data["sentences"]:
        sid = sent["id"]
        text = sent["ja"]
        jobs.append((text, JA_VOICE, NORMAL_RATE, AUDIO_DIR / f"{sid}.mp3"))
        jobs.append((text, JA_VOICE, SLOW_RATE, AUDIO_DIR / f"{sid}_slow.mp3"))

    print(f"Generating {len(jobs)} Japanese Neural MP3 files into {AUDIO_DIR} ...")
    sem = asyncio.Semaphore(CONCURRENCY)
    results = await asyncio.gather(
        *(synth_one(sem, t, v, r, path, force=args.force) for t, v, r, path in jobs)
    )
    ok = results.count("ok")
    skip = results.count("skip")
    fail = results.count("fail")
    total_kb = sum(f.stat().st_size for f in AUDIO_DIR.glob("*.mp3")) / 1024
    print(f"Done: {ok} generated, {skip} skipped, {fail} failed. Total size: {total_kb:.1f} KB")
    if fail > 0:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
