"""One-time local model preparation. Never download weights on an API request."""

import json
import sys
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory
from urllib.request import urlopen

CACHE = Path(__file__).resolve().parents[1] / ".brain-cache"
WEIGHTS = CACHE / "Qwen3-1.7B-Q8_0.gguf"
URL = ("https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/resolve/"
       "90862c4b9d2787eaed51d12237eafdfe7c5f6077/" + WEIGHTS.name)
EXPECTED = "061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a"
EN_ML = CACHE / "en-ml"
HPLT = "https://huggingface.co/HPLT/translate-en-ml-v2.0-hplt_opus"
REVISION = "0bb916b2f78a27109fe3627be237838c8493e57c"


def verify(stream, output=None, expected=EXPECTED):
    digest = sha256()
    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
        digest.update(chunk)
        if output:
            output.write(chunk)
    if digest.hexdigest() != expected:
        raise ValueError("The local model file does not match the pinned release.")


def fetch(target, url, expected):
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        with target.open("rb") as source:
            verify(source, expected=expected)
        return
    with NamedTemporaryFile(dir=target.parent, delete=False) as temp:
        path = Path(temp.name)
    try:
        with urlopen(url, timeout=90) as source, path.open("wb") as dest:
            verify(source, dest, expected)
        path.replace(target)
    finally:
        path.unlink(missing_ok=True)


def prepare_malayalam():
    from ctranslate2.converters import MarianConverter
    from sentencepiece import SentencePieceProcessor

    url = f"{HPLT}/resolve/{REVISION}/"
    model = CACHE / "translation-source" / "model.npz.best-chrf.npz"
    tokenizer = EN_ML / "model.en-ml.spm"
    fetch(model, url + model.name, "017ba87a8073b39beb270e97457fa38f279b34c6883f298a70d932d15d412195")
    fetch(tokenizer, url + tokenizer.name, "96366841a894d0c0202fc9c9ce781063c08649a0551df34476b98384c5c50ce8")
    # Marian shares a single SentencePiece vocabulary between its encoder and decoder.
    sp = SentencePieceProcessor(model_file=str(tokenizer))
    with TemporaryDirectory(dir=CACHE) as temp:
        vocab = Path(temp) / "vocab.yml"
        with vocab.open("w", encoding="utf-8") as stream:
            for index in range(sp.get_piece_size()):
                piece = json.dumps(sp.id_to_piece(index), ensure_ascii=False)
                stream.write(f"{piece}: {index}\n")
        output = Path(temp) / "converted"
        MarianConverter(str(model), [str(vocab)]).convert(str(output), quantization="int8")
        (output / "NOTICE").write_text(
            f"HPLT MT v2.0 English to Malayalam, HPLT project. {HPLT}/tree/{REVISION}\n"
            "CC BY 4.0 https://creativecommons.org/licenses/by/4.0/\n"
            "Converted from Marian to CTranslate2 and quantized to int8 by MY SOLAR.\n",
            encoding="utf-8")
        for file in output.iterdir():
            file.replace(EN_ML / file.name)


def prepare():
    fetch(WEIGHTS, URL, EXPECTED)
    prepare_malayalam()


if __name__ == "__main__":
    # Support the same private dependency directory as the API worker.
    if (CACHE / "python").is_dir():
        sys.path.append(str(CACHE / "python"))
    prepare()
    print("Verified", WEIGHTS.name, "and prepared English to Malayalam translation.")
