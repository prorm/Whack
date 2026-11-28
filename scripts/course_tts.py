"""Narration for FLUX Learn lessons. Two providers, cached by (provider, voice, lang, text).

Google Cloud TTS Chirp3-HD (solar course, English):
  python scripts/course_tts.py plan                 # chars + worst-case cost
  python scripts/course_tts.py run                  # -> app/public/media/learn/vo_<id>.m4a + vo.json
  python scripts/course_tts.py music                # loop a Lyria bed into .../bed.m4a

ElevenLabs text-to-speech WITH TIMESTAMPS (Backend & Payments course, and Hindi/Kannada):
  python scripts/course_tts.py eleven --script script_pay.json           # English narrator
  python scripts/course_tts.py eleven --script script.json --lang hi     # Hindi lesson narration
  python scripts/course_tts.py eleven-plan --script script_pay.json      # chars + cost, no call

ElevenLabs Text to Dialogue (two-voice reels for the 3 payment incidents):
  python scripts/course_tts.py dialogue   # app/src/flux/dialogue.json -> public/media/flux/vo_dlg_<id>.m4a

One narrator voice (ELEVENLABS_VOICE_ID, or the script's "voice"). The with-timestamps endpoint returns
per-character start/end times; we fold them into per-WORD timings so the player can run karaoke captions
exactly in time with the voice. Audio is generated ONCE and committed; the cache in outputs/learn_tts means
re-runs cost $0. Every call goes through the CostLedger (guard() first). Captions are the script text;
durations + word timings go to vo.json (English) or vo_<lang>.json.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import subprocess
import sys
import wave
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from core.cost_ledger import CostLedger  # noqa: E402

LEARN = ROOT / "app" / "src" / "flux" / "learn"
SCRIPT = LEARN / "script.json"
OUT = ROOT / "outputs" / "learn_tts"
SHIP = ROOT / "app" / "public" / "media" / "learn"
USD_PER_CHAR = 30 / 1_000_000  # Chirp3-HD list price
MUSIC = Path("D:/FACELESS AI/audio_samples/music/track_1_warm_rhodes_lofi.wav")

# ---- ElevenLabs config (overridable by env / config/models.json) -------------------------------------------
ELEVEN_BASE = "https://api.elevenlabs.io/v1/text-to-speech"
# eleven_multilingual_v2 covers English + Hindi well. Kannada is partial — review output before shipping.
ELEVEN_MODEL = os.environ.get("ELEVENLABS_MODEL_ID", "eleven_multilingual_v2")
ELEVEN_VOICE = os.environ.get("ELEVENLABS_VOICE_ID", "21m00Tcm4TlvDq8ikWAM")  # one narrator voice
ELEVEN_MAX_CHARS = int(os.environ.get("ELEVENLABS_MAX_CHARS", "1200"))  # per-line cap; server enforces the same
LANG_CODE = {"en": "en", "hi": "hi", "kn": "kn"}  # ISO codes ElevenLabs accepts as language_code


def _eleven_usd_per_char() -> float:
    """Per-character USD. Reads config/models.json models.elevenlabs_tts.price.per_char if present, else a default."""
    try:
        reg = json.loads((ROOT / "config" / "models.json").read_text(encoding="utf-8"))
        per = reg.get("models", {}).get("elevenlabs_tts", {}).get("price", {}).get("per_char")
        if per:
            return float(per)
    except Exception:
        pass
    return float(os.environ.get("ELEVENLABS_USD_PER_1K", "0.30")) / 1000  # ~$0.30 / 1k chars (Creator-tier list)

S = json.loads(SCRIPT.read_text(encoding="utf-8"))
SPOKEN = {"A.M.": "A M"}


def spoken(text: str) -> str:
    for a, b in SPOKEN.items():
        text = text.replace(a, b)
    return text


def plan() -> None:
    n = sum(len(spoken(l["text"])) for l in S["lines"])
    print(f"{len(S['lines'])} lines, {n} chars, worst case ${n * USD_PER_CHAR:.3f}")


def synth(headers: dict, voice: str, text: str) -> bytes:
    import requests
    body = {"input": {"text": text}, "voice": {"languageCode": voice[:5], "name": voice},
            "audioConfig": {"audioEncoding": "LINEAR16", "sampleRateHertz": 24000}}
    r = requests.post("https://texttospeech.googleapis.com/v1/text:synthesize", headers=headers, json=body, timeout=120)
    if r.status_code != 200:
        raise RuntimeError(f"{r.status_code} {r.text[:200]}")
    return base64.b64decode(r.json()["audioContent"])


def run() -> None:
    import google.auth
    from google.auth.transport.requests import Request
    os.environ.setdefault("GOOGLE_APPLICATION_CREDENTIALS", str(ROOT / "google_credentials.json"))
    creds, proj = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
    creds.refresh(Request())
    headers = {"Authorization": f"Bearer {creds.token}", "Content-Type": "application/json", "x-goog-user-project": proj}
    OUT.mkdir(parents=True, exist_ok=True)
    SHIP.mkdir(parents=True, exist_ok=True)
    ledger = CostLedger("learn-tts-" + datetime.now().strftime("%Y%m%d-%H%M%S"))
    todo = []
    for l in S["lines"]:
        key = hashlib.sha1(f"{S['voice']}|{spoken(l['text'])}".encode()).hexdigest()[:12]
        if not (OUT / f"{key}.wav").exists():
            todo.append(l)
    ledger.guard(sum(len(spoken(l["text"])) for l in todo) * USD_PER_CHAR, f"{len(todo)} TTS lines")
    voice = S["voice"]
    durations = {}
    for l in S["lines"]:
        text = spoken(l["text"])
        key = hashlib.sha1(f"{S['voice']}|{text}".encode()).hexdigest()[:12]
        wav = OUT / f"{key}.wav"
        if not wav.exists():
            with ledger.track(f"learn_tts_{l['id']}", voice, "audio") as rec:
                try:
                    data = synth(headers, voice, text)
                except RuntimeError as e:  # locale voice missing: fall back once, for every line
                    print("fallback:", e)
                    voice = S["fallbackVoice"]
                    data = synth(headers, voice, text)
                rec.usd = len(text) * USD_PER_CHAR
                rec.extra["chars"] = len(text)
            wav.write_bytes(data)
        with wave.open(str(wav)) as w:
            durations[l["id"]] = round(w.getnframes() / w.getframerate(), 3)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-af", "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse",
                        "-c:a", "aac", "-b:a", "64k", str(SHIP / f"vo_{l['id']}.m4a")], check=True)
        out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(SHIP / f"vo_{l['id']}.m4a")], capture_output=True, text=True)
        durations[l["id"]] = round(float(out.stdout.strip()), 3)
        print(l["id"], durations[l["id"]], "s", flush=True)
    (SCRIPT.parent / "vo.json").write_text(json.dumps({"voice": voice, "durations": durations}, indent=1), encoding="utf-8")
    print("spent this run $%.4f, lifetime $%.4f" % (ledger.spent_this_run(), ledger.spent_total()))


def music() -> None:
    SHIP.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(MUSIC), "-af", "afade=t=in:d=1.5,volume=0.9", "-c:a", "aac", "-b:a", "96k", str(SHIP / "bed.m4a")], check=True)
    print("bed.m4a", (SHIP / "bed.m4a").stat().st_size // 1024, "KB")


# ---------------------------------------------------------------- ElevenLabs: TTS with per-word timestamps
def words_from_alignment(text: str, alignment: dict) -> list[dict]:
    """Fold ElevenLabs' per-character timings into per-word timings: [{w, t0, t1}] in seconds."""
    chars = alignment.get("characters") or list(text)
    starts = alignment.get("character_start_times_seconds") or []
    ends = alignment.get("character_end_times_seconds") or []
    words: list[dict] = []
    cur, t0, last = "", None, 0.0
    for i, ch in enumerate(chars):
        s = starts[i] if i < len(starts) else last
        e = ends[i] if i < len(ends) else s
        if ch.isspace():
            if cur:
                words.append({"w": cur, "t0": round(t0 or 0.0, 3), "t1": round(last, 3)})
                cur, t0 = "", None
        else:
            if t0 is None:
                t0 = s
            cur += ch
            last = e
    if cur:
        words.append({"w": cur, "t0": round(t0 or 0.0, 3), "t1": round(last, 3)})
    return words


def synth_eleven(api_key: str, voice: str, text: str, lang: str) -> tuple[bytes, dict]:
    """Call the with-timestamps endpoint. Returns (mp3 bytes, alignment dict)."""
    import requests
    body = {"text": text, "model_id": ELEVEN_MODEL, "voice_settings": {"stability": 0.5, "similarity_boost": 0.8}}
    if lang in LANG_CODE:
        body["language_code"] = LANG_CODE[lang]
    r = requests.post(f"{ELEVEN_BASE}/{voice}/with-timestamps", headers={"xi-api-key": api_key, "Content-Type": "application/json"}, json=body, timeout=120)
    if r.status_code != 200:
        raise RuntimeError(f"{r.status_code} {r.text[:200]}")
    j = r.json()
    return base64.b64decode(j["audio_base64"]), (j.get("alignment") or j.get("normalized_alignment") or {})


def _script_path(name: str) -> Path:
    p = Path(name)
    return p if p.is_absolute() else LEARN / p.name


def eleven_plan(script_path: Path) -> None:
    s = json.loads(script_path.read_text(encoding="utf-8"))
    n = sum(len(spoken(l["text"])) for l in s["lines"])
    over = [l["id"] for l in s["lines"] if len(spoken(l["text"])) > ELEVEN_MAX_CHARS]
    print(f"{len(s['lines'])} lines, {n} chars, worst case ${n * _eleven_usd_per_char():.3f} (ElevenLabs {ELEVEN_MODEL})")
    if over:
        print(f"OVER {ELEVEN_MAX_CHARS}-char cap: {', '.join(over)}")


def run_eleven(script_path: Path, lang: str = "en") -> None:
    """Synthesise every line with ElevenLabs, cache mp3 + alignment, ship m4a, and write vo[_lang].json with word timings."""
    api_key = os.environ.get("ELEVENLABS_API_KEY") or os.environ.get("XI_API_KEY")
    if not api_key:
        sys.exit("Set ELEVENLABS_API_KEY (npx -y @elevenlabs/cli@latest onboard init writes it to a gitignored .env).")
    s = json.loads(script_path.read_text(encoding="utf-8"))
    voice = os.environ.get("ELEVENLABS_VOICE_ID") or s.get("voice") or ELEVEN_VOICE
    OUT.mkdir(parents=True, exist_ok=True)
    SHIP.mkdir(parents=True, exist_ok=True)
    per_char = _eleven_usd_per_char()
    for l in s["lines"]:
        if len(spoken(l["text"])) > ELEVEN_MAX_CHARS:
            sys.exit(f"{l['id']} is over the {ELEVEN_MAX_CHARS}-char cap. Split it.")
    ledger = CostLedger("learn-tts-11l-" + datetime.now().strftime("%Y%m%d-%H%M%S"))
    todo = [l for l in s["lines"] if not (OUT / f"{_key(voice, lang, l['text'])}.mp3").exists()]
    ledger.guard(sum(len(spoken(l["text"])) for l in todo) * per_char, f"{len(todo)} ElevenLabs lines")
    # non-English audio/captions ship under a language suffix so English stays the default
    suffix = "" if lang == "en" else f"_{lang}"
    durations: dict[str, float] = {}
    words: dict[str, list] = {}
    for l in s["lines"]:
        text = spoken(l["text"])
        key = _key(voice, lang, l["text"])
        mp3, align = OUT / f"{key}.mp3", OUT / f"{key}.align.json"
        if not mp3.exists():
            with ledger.track(f"learn_tts_{lang}_{l['id']}", f"elevenlabs/{voice}", "audio") as rec:
                data, alignment = synth_eleven(api_key, voice, text, lang)
                rec.usd = len(text) * per_char
                rec.extra["chars"] = len(text)
                rec.extra["lang"] = lang
            mp3.write_bytes(data)
            align.write_text(json.dumps(alignment), encoding="utf-8")
        alignment = json.loads(align.read_text(encoding="utf-8")) if align.exists() else {}
        words[l["id"]] = words_from_alignment(text, alignment)
        out_m4a = SHIP / f"vo{suffix}_{l['id']}.m4a"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(mp3), "-c:a", "aac", "-b:a", "64k", str(out_m4a)], check=True)
        probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(out_m4a)], capture_output=True, text=True)
        durations[l["id"]] = round(float(probe.stdout.strip()), 3)
        print(l["id"], durations[l["id"]], "s,", len(words[l["id"]]), "words", flush=True)
    vo = {"voice": voice, "provider": "elevenlabs", "lang": lang, "durations": durations, "words": words}
    (LEARN / f"vo{suffix}.json").write_text(json.dumps(vo, indent=1, ensure_ascii=False), encoding="utf-8")
    print("spent this run $%.4f, lifetime $%.4f" % (ledger.spent_this_run(), ledger.spent_total()))


def _key(voice: str, lang: str, text: str) -> str:
    return hashlib.sha1(f"elevenlabs|{ELEVEN_MODEL}|{voice}|{lang}|{spoken(text)}".encode()).hexdigest()[:12]


# ---------------------------------------------------------------- ElevenLabs Text to Dialogue (two-voice reels)
DIALOGUE = ROOT / "app" / "src" / "flux" / "dialogue.json"
FLUX_SHIP = ROOT / "app" / "public" / "media" / "flux"


def dialogue() -> None:
    """Pre-generate the three two-voice incident clips with ElevenLabs Text to Dialogue; ship vo_dlg_<id>.m4a."""
    import requests
    api_key = os.environ.get("ELEVENLABS_API_KEY") or os.environ.get("XI_API_KEY")
    if not api_key:
        sys.exit("Set ELEVENLABS_API_KEY (npx -y @elevenlabs/cli@latest onboard init).")
    d = json.loads(DIALOGUE.read_text(encoding="utf-8"))
    voices = {"a": os.environ.get("ELEVENLABS_VOICE_A", d["voices"]["a"]), "b": os.environ.get("ELEVENLABS_VOICE_B", d["voices"]["b"])}
    model = d.get("model_id", "eleven_v3")
    OUT.mkdir(parents=True, exist_ok=True)
    FLUX_SHIP.mkdir(parents=True, exist_ok=True)
    per_char = _eleven_usd_per_char()
    todo = sum(len(ln["t"]) for c in d["clips"] for ln in c["lines"])
    ledger = CostLedger("reel-dialogue-" + datetime.now().strftime("%Y%m%d-%H%M%S"))
    ledger.guard(todo * per_char, f"{len(d['clips'])} dialogue clips")
    for c in d["clips"]:
        inputs = [{"text": ln["t"], "voice_id": voices[ln["s"]]} for ln in c["lines"]]
        chars = sum(len(ln["t"]) for ln in c["lines"])
        key = hashlib.sha1(f"dialogue|{model}|{json.dumps(inputs, ensure_ascii=False)}".encode()).hexdigest()[:12]
        mp3 = OUT / f"dlg_{key}.mp3"
        if not mp3.exists():
            with ledger.track(f"reel_dialogue_{c['id']}", f"elevenlabs/{model}", "audio") as rec:
                r = requests.post("https://api.elevenlabs.io/v1/text-to-dialogue",
                                  headers={"xi-api-key": api_key, "Content-Type": "application/json"},
                                  json={"inputs": inputs, "model_id": model}, timeout=180)
                if r.status_code != 200:
                    raise RuntimeError(f"{r.status_code} {r.text[:200]}")
                rec.usd = chars * per_char
                rec.extra["chars"] = chars
            mp3.write_bytes(r.content)
        out_m4a = FLUX_SHIP / f"vo_dlg_{c['id']}.m4a"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(mp3), "-c:a", "aac", "-b:a", "72k", str(out_m4a)], check=True)
        print(c["id"], "->", out_m4a.name, flush=True)
    print("spent this run $%.4f, lifetime $%.4f" % (ledger.spent_this_run(), ledger.spent_total()))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "plan"
    if cmd in ("eleven", "eleven-plan"):
        ap = argparse.ArgumentParser()
        ap.add_argument("cmd")
        ap.add_argument("--script", default="script_pay.json")
        ap.add_argument("--lang", default="en", choices=sorted(LANG_CODE))
        a = ap.parse_args()
        (eleven_plan if cmd == "eleven-plan" else lambda p: run_eleven(p, a.lang))(_script_path(a.script))
    else:
        {"plan": plan, "run": run, "music": music, "dialogue": dialogue}[cmd]()
