"""One-time local model preparation. Never download weights on an API request."""

from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

CACHE = Path(__file__).resolve().parents[1] / ".brain-cache"
WEIGHTS = CACHE / "Qwen3-1.7B-Q8_0.gguf"
URL = ("https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/resolve/"
       "90862c4b9d2787eaed51d12237eafdfe7c5f6077/" + WEIGHTS.name)
EXPECTED = "061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a"


def verify(stream, output=None):
    digest = sha256()
    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
        digest.update(chunk)
        if output:
            output.write(chunk)
    if digest.hexdigest() != EXPECTED:
        raise ValueError("The local model file does not match the pinned release.")


def prepare():
    CACHE.mkdir(exist_ok=True)
    if WEIGHTS.exists():
        with WEIGHTS.open("rb") as source:
            verify(source)
        return
    with NamedTemporaryFile(dir=CACHE, delete=False) as temp:
        path = Path(temp.name)
    try:
        with urlopen(URL, timeout=90) as source, path.open("wb") as dest:
            verify(source, dest)
        path.replace(WEIGHTS)
    finally:
        path.unlink(missing_ok=True)


if __name__ == "__main__":
    prepare()
    print("Verified", WEIGHTS.name)
