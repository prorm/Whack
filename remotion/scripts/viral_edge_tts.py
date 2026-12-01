"""Free dry-run TTS for the viral reels: Microsoft Edge neural voices with word boundaries.

    python viral_edge_tts.py <voice> <rate> <pitch> <out.mp3> <out.json>   (text on stdin, UTF-8)

Writes the MP3 and [{"text", "start", "end"}] word timings in seconds. No API key, no spend.
"""
import asyncio
import json
import sys

import edge_tts


async def main() -> None:
    voice, rate, pitch, out_mp3, out_json = sys.argv[1:6]
    text = sys.stdin.buffer.read().decode("utf-8")
    communicate = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch, boundary="WordBoundary")
    words = []
    with open(out_mp3, "wb") as audio:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 10_000_000
                words.append({"text": chunk["text"], "start": start, "end": start + chunk["duration"] / 10_000_000})
    with open(out_json, "w", encoding="utf-8") as handle:
        json.dump(words, handle)


asyncio.run(main())
