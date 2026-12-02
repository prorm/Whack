"""Narration for the Paylane module explainers (app/src/capx/motion/paylane-explainers.ts).

Google Cloud TTS Chirp3-HD, the same en-IN narrator as FLUX Learn. Plain text in, so no style prompt can leak into
the audio. One clip per caption line, cached by (voice, text) in outputs/paylane_explainers/tts and reused at $0.
Every paid call goes through the CostLedger, with guard() first.

  node scripts/capx/paylane_explainers.mjs lines > lines.json
  python scripts/paylane_explainer_tts.py plan lines.json     # chars + cost, no call
  python scripts/paylane_explainer_tts.py run lines.json      # synthesize, write the timing file
"""
from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from core.cost_ledger import CostLedger  # noqa: E402

VOICE = "en-IN-Chirp3-HD-Charon"
USD_PER_CHAR = 30 / 1_000_000  # Chirp3-HD list price
CACHE = ROOT / "outputs" / "paylane_explainers" / "tts"
TIMING = ROOT / "app" / "src" / "capx" / "motion" / "paylane-explainers.timing.json"


def key(text: str) -> str:
    return hashlib.sha1(f"{VOICE}|{text}".encode()).hexdigest()[:16]


def trimmed(path: Path) -> Path:
    """The clip without leading/trailing silence: this is what plays, so this is what is timed."""
    out = path.with_suffix(".trim.wav")
    if not out.exists():
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(path), "-af",
                        "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse",
                        str(out)], check=True)
    return out


def seconds(path: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True)
    return round(float(out.stdout.strip()), 3)


def main() -> None:
    mode, src = sys.argv[1], Path(sys.argv[2])
    lines: list[str] = sorted(set(json.loads(src.read_text(encoding="utf-8"))))
    todo = [t for t in lines if not (CACHE / f"{key(t)}.wav").exists()]
    cost = sum(len(t) for t in todo) * USD_PER_CHAR
    print(f"{len(lines)} lines, {len(todo)} to synthesize, {sum(len(t) for t in todo)} chars, ${cost:.4f}")
    if mode == "plan":
        return
    CACHE.mkdir(parents=True, exist_ok=True)
    ledger = CostLedger("paylane-explainer-tts-" + datetime.now().strftime("%Y%m%d-%H%M%S"))
    if todo:
        ledger.guard(cost, f"{len(todo)} explainer narration lines")
        import google.auth
        from google.auth.transport.requests import Request
        from course_tts import synth
        os.environ.setdefault("GOOGLE_APPLICATION_CREDENTIALS", str(ROOT / "google_credentials.json"))
        creds, proj = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
        creds.refresh(Request())
        headers = {"Authorization": f"Bearer {creds.token}", "Content-Type": "application/json", "x-goog-user-project": proj}
        for text in todo:
            with ledger.track(f"paylane_explainer_tts_{key(text)}", VOICE, "tts") as rec:  # not "audio": the ledger prices that modality by STT seconds
                data = synth(headers, VOICE, text)
                rec.usd = len(text) * USD_PER_CHAR
                rec.extra["chars"] = len(text)
            (CACHE / f"{key(text)}.wav").write_bytes(data)
            print("  ", text[:70], flush=True)
    timing = json.loads(TIMING.read_text(encoding="utf-8")) if TIMING.exists() else {}
    for text in lines:
        timing[text] = seconds(trimmed(CACHE / f"{key(text)}.wav"))
    TIMING.write_text(json.dumps(dict(sorted(timing.items())), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print("timing written for", len(lines), "lines; spent this run $%.4f, lifetime $%.4f" % (ledger.spent_this_run(), ledger.spent_total()))


if __name__ == "__main__":
    main()
