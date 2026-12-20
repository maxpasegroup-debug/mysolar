"""Process one 16 kHz mono PCM utterance per line without retaining audio."""
import base64
import json
import sys

import numpy as np
from faster_whisper import WhisperModel


def transcribe(model, line):
    audio = np.frombuffer(base64.b64decode(line.strip(), validate=True), dtype="<i2")
    samples = audio.astype(np.float32) / 32768
    segments, info = model.transcribe(
        samples, task="transcribe", beam_size=2, no_repeat_ngram_size=5, temperature=0.0, condition_on_previous_text=False,
        max_new_tokens=min(416, 32 + len(samples) // 1100),
        language_detection_segments=1, vad_filter=False,
    )
    return {"language": info.language, "text": "".join(s.text for s in segments).strip()}


if __name__ == "__main__":
    model = WhisperModel(sys.argv[1], device="cpu", compute_type="int8",
                         cpu_threads=4, local_files_only=True)
    for line in sys.stdin.buffer:
        try:
            print(json.dumps(transcribe(model, line)), flush=True)
        except Exception:
            print("{}", flush=True)
