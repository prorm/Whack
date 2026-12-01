"""Budgeted ElevenLabs client for the offline media scripts (lesson and reel narration).

Every call is estimated, checked with CostLedger.guard() and logged to reports/cost_log.jsonl.
Results are cached under outputs/elevenlabs/ by a hash of the request, so a re-run costs $0.
The key is read from ELEVENLABS_API_KEY (.env); it is never printed or written anywhere.

    from core.cost_ledger import CostLedger
    from core.elevenlabs_client import ElevenLabs
    eleven = ElevenLabs(CostLedger("course_tts"))
    audio_mp3, words = eleven.speak("Cold makes volts.", voice="EXAVITQu4vr4xnSDxMaL", language="en")
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import urllib.error
import urllib.request

from .cost_ledger import CostLedger, estimate_characters
from .settings import model_registry, require_legacy_provider_enabled, settings

API = "https://api.elevenlabs.io/v1"


def _role(name: str) -> str:
    return model_registry()["elevenlabs_roles"][name]["candidates"][0]


def words_from_alignment(alignment: dict | None) -> list[dict]:
    """Character timings -> [{text, start, end}] per word, the shape the app's karaoke captions use."""
    if not alignment:
        return []
    chars = alignment.get("characters") or []
    starts = alignment.get("character_start_times_seconds") or []
    ends = alignment.get("character_end_times_seconds") or []
    if not (len(chars) == len(starts) == len(ends)):
        return []
    words: list[dict] = []
    current: dict | None = None
    for ch, s, e in zip(chars, starts, ends):
        if ch.isspace():
            current = None
            continue
        if current is None:
            current = {"text": "", "start": round(float(s), 3), "end": round(float(e), 3)}
            words.append(current)
        current["text"] += ch
        current["end"] = round(float(e), 3)
    return words


class ElevenLabs:
    def __init__(self, ledger: CostLedger, key: str | None = None):
        self.ledger = ledger
        self.key = key or os.getenv("ELEVENLABS_API_KEY")
        self.cache = settings().outputs_dir / "elevenlabs"
        self.cache.mkdir(exist_ok=True)

    def _post(self, path: str, body: dict) -> dict:
        require_legacy_provider_enabled()
        if not self.key:
            raise RuntimeError("ELEVENLABS_API_KEY is not set. Run `npx -y @elevenlabs/cli@latest onboard init`.")
        req = urllib.request.Request(f"{API}{path}", data=json.dumps(body).encode(), method="POST",
                                     headers={"xi-api-key": self.key, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"ElevenLabs returned HTTP {e.code}") from None

    def speak(self, text: str, *, voice: str, language: str = "en", model: str | None = None,
              test: str = "elevenlabs_tts") -> tuple[bytes, list[dict]]:
        """Text to speech with word timings. Cached; billed by characters through the ledger."""
        model = model or (_role("voice_tts_indic") if language == "kn" else _role("voice_tts"))
        key = hashlib.sha256(json.dumps([voice, model, language, text]).encode()).hexdigest()[:24]
        mp3, meta = self.cache / f"{key}.mp3", self.cache / f"{key}.json"
        if mp3.exists() and meta.exists():
            return mp3.read_bytes(), json.loads(meta.read_text(encoding="utf-8"))["words"]
        self.ledger.guard(estimate_characters(model, len(text)), f"ElevenLabs TTS ({len(text)} chars)")
        with self.ledger.track(test, model, "characters") as rec:
            raw = self._post(f"/text-to-speech/{voice}/with-timestamps?output_format=mp3_44100_128",
                             {"text": text, "model_id": model, "language_code": language})
            rec.extra["characters"] = len(text)
            audio = base64.b64decode(raw["audio_base64"])
            rec.bytes_out = len(audio)
        words = words_from_alignment(raw.get("normalized_alignment") or raw.get("alignment"))
        mp3.write_bytes(audio)
        meta.write_text(json.dumps({"model": model, "voice": voice, "language": language, "text": text, "words": words},
                                   ensure_ascii=False), encoding="utf-8")
        return audio, words
