"""Process one 16 kHz mono PCM utterance per line without retaining audio."""
import base64
import json
import sys

import numpy as np
from faster_whisper import WhisperModel


class ConversationModel(WhisperModel):
    first_window = None
    preference = ""

    def detect_language(self, *args, **kwargs):
        # Match the decoder's content_frames in faster-whisper 1.2.1. Its
        # feature extractor appends one final frame used only for padding.
        if kwargs.get("features") is not None:
            kwargs["features"] = kwargs["features"][..., :-1]
        code, confidence, scores = super().detect_language(*args, **kwargs)
        # Keep English switch commands intelligible in a Malayalam call.
        # Short Malayalam phrases are often decoded as Tamil. Honour the
        # explicit preference while leaving auto detection multilingual.
        if (self.preference == "ml" and (code != "en" or confidence < 0.55)
                or self.preference == "en" and confidence < 0.55):
            code = self.preference
            confidence = dict(scores).get(code, 0.0)
        return code, confidence, scores

    def get_prompt(self, tokenizer, *args, **kwargs):
        # An English spelling hint on non-English audio can itself be
        # transcribed as a word, especially on short Malayalam questions.
        if self.preference and tokenizer.language_code == "en":
            kwargs["hotwords"] = "Malayalam"
        return super().get_prompt(tokenizer, *args, **kwargs)

    def encode(self, features):
        # Language identification and decoding usually need the same window.
        # Reuse only an exact match within this one serial request.
        if self.first_window is not None:
            previous, output = self.first_window
            self.first_window = None
            if np.array_equal(previous, features):
                return output
        output = super().encode(features)
        self.first_window = features.copy(), output
        return output


def transcribe(model, line):
    mode, _, data = line.strip().rpartition(b":")
    if mode not in (b"", b"auto", b"en", b"ml"):
        raise ValueError("Invalid speech mode")
    audio = np.frombuffer(base64.b64decode(data, validate=True), dtype="<i2")
    samples = audio.astype(np.float32) / 32768
    model.preference = mode.decode("ascii")
    try:
        segments, info = model.transcribe(
            samples, task="transcribe", beam_size=1 if mode else 2,
            no_repeat_ngram_size=5, temperature=0.0, condition_on_previous_text=False,
            max_new_tokens=min(416, 32 + len(samples) // 1100),
            language_detection_segments=1, vad_filter=False,
        )
        return {"language": info.language, "text": "".join(s.text for s in segments).strip()}
    finally:
        model.first_window = None
        model.preference = ""


if __name__ == "__main__":
    model = ConversationModel(sys.argv[1], device="cpu", compute_type="int8",
                              cpu_threads=4, local_files_only=True)
    for line in sys.stdin.buffer:
        try:
            print(json.dumps(transcribe(model, line)), flush=True)
        except Exception:
            print("{}", flush=True)
        finally:
            del line
