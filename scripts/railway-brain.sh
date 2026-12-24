#!/bin/sh
# Run from the Docker build. Each phase is independently cacheable.
set -eu
cd "$(dirname "$0")/.."

export PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
venv=${UMMUKULSU_VENV:-"$PWD/brain/.venv"}
python="$venv/bin/python"

install_runtime() {
    if [ "$(uname -sm)" != "Linux x86_64" ]; then
        echo "The pinned Ummukulsu CPU wheel requires Linux x86_64." >&2
        exit 1
    fi
    python3 -m venv "$venv"
    wheel=llama_cpp_python-0.3.38-py3-none-manylinux2014_x86_64.manylinux_2_17_x86_64.whl
    digest=9a27213ff2b65614f3a25d87cf1721829588ed475650e84ded16a8dedb033426
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    # Both URLs identify the same upstream release. Verify before installing.
    curl --fail --silent --show-error --location --proto '=https' --connect-timeout 15 \
        --max-time 240 --retry 1 -o "$tmp/$wheel" \
        "https://github.com/abetlen/llama-cpp-python/releases/download/v0.3.38/$wheel" ||
    curl --fail --silent --show-error --location --proto '=https' --connect-timeout 15 \
        --max-time 240 --retry 2 -H 'Accept: application/octet-stream' -o "$tmp/$wheel" \
        https://api.github.com/repos/abetlen/llama-cpp-python/releases/assets/782418912
    printf '%s  %s\n' "$digest" "$tmp/$wheel" | sha256sum --check -
    "$python" -m pip install --disable-pip-version-check --no-cache-dir --only-binary=:all: \
        --timeout 60 --retries 4 -r brain/training-requirements.txt "$tmp/$wheel"
    "$python" -m pip check
    "$python" -c 'import llama_cpp, numpy, pydantic, pypdf, defusedxml, gguf'
}

prepare_weights() {
    # brain.prepare verifies the pinned SHA-256 before atomically publishing the file.
    "$python" -m brain.prepare
}

train_solar() {
    # The adapter trainer also builds model.npz. Only repository examples are used.
    "$python" -m brain.train_adapter
    "$python" -m brain.train_policy
    "$python" -m brain.train_knowledge
    "$python" -m brain.evaluate
}

prepare_voice() {
    mkdir -p .voice-cache
    if [ "${SIA_VOICE_ENABLED:-false}" = true ] && [ "${SIA_VOICE_DOWNLOAD:-true}" != false ]; then
        node server/scripts/download-voice.mjs
    fi
    if [ "${SIA_WHISPER_ENABLED:-false}" != true ]; then return; fi

    # The speech worker runs in its own environment, isolated from the chat model.
    dir=.voice-cache/whisper
    mkdir -p "$dir/model"
    if [ ! -x "$dir/venv/bin/python" ]; then
        python3 -m venv "$dir/venv"
        "$dir/venv/bin/python" -m pip install --disable-pip-version-check --no-cache-dir \
            --only-binary=:all: --timeout 60 --retries 4 faster-whisper==1.2.1
    fi
    "$dir/venv/bin/python" -m pip check
    revision=536b0662742c02347bc0e980a01041f333bce120
    while read -r digest name; do
        target="$dir/model/$name"
        if [ ! -f "$target" ]; then
            curl --fail --silent --show-error --location --proto '=https' --retry 3 \
                --connect-timeout 20 --max-time 600 -o "$target.part" \
                "https://huggingface.co/Systran/faster-whisper-small/resolve/$revision/$name"
            printf '%s  %s\n' "$digest" "$target.part" | sha256sum --check -
            mv "$target.part" "$target"
        else
            printf '%s  %s\n' "$digest" "$target" | sha256sum --check -
        fi
    done <<'FILES'
b55496ac7940a7ae47d2c01eab40edfd8701feec1229d9cce3b40014383fb828 config.json
3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671 model.bin
fb7b63191e9bb045082c79fd742a3106a12c99513ab30df4a0d47fa6cb6fd0ab tokenizer.json
34ce3fe1c5041027b3f8d42912270993f986dbc4bb34cf27f951e34a1e453913 vocabulary.txt
FILES
    HF_HUB_OFFLINE=1 "$dir/venv/bin/python" -I server/scripts/whisper.py "$dir/model" </dev/null
}

case "${1:-all}" in
    install) install_runtime ;;
    weights) prepare_weights ;;
    train) train_solar ;;
    voice) prepare_voice ;;
    all) install_runtime; prepare_weights; train_solar; prepare_voice ;;
    *) echo "Usage: sh scripts/railway-brain.sh [install|weights|train|voice|all]" >&2; exit 2 ;;
esac
