"""Private API subprocess. One JSON message per line, no network service."""

import json
import os
import sys
from functools import partial
from concurrent.futures import ThreadPoolExecutor
from threading import Lock, Timer

from .dialogue import Turn, respond
from .language import SolarWriter, reference
from .model import VERSION, SolarModel
from .solar_math import Calculation, calculate
from .services import Description, Translation, description, translate, translate_known


def bounded_reply(key, result, send, seconds, operation):
    # The original result remains available under CPU pressure. Never emit a
    # second reply after the deadline, even if the worker later completes.
    completion = Lock()

    def finish(answer):
        if completion.acquire(blocking=False):
            send({"id": key, "result": answer})

    deadline = Timer(seconds, finish, args=(result,))
    deadline.start()
    try:
        answer = operation()
    except Exception:
        answer = result
    finally:
        deadline.cancel()
    finish(answer)


def compose(writer, key, question, source, result, send, seconds):
    def write():
        text = writer.write(question, source)
        return {**result, "answer": text} if text else result
    bounded_reply(key, result, send, seconds, write)


def translate_message(writer, key, request, send, seconds):
    completed = Lock()

    def finish(text=None):
        if completed.acquire(blocking=False):
            send({"id": key, "result": {"translation": text}} if text else {"id": key, "error": "rejected"})

    deadline = Timer(seconds, finish)
    deadline.start()
    try:
        finish(translate(writer, request))
    except Exception:
        finish()
    finally:
        deadline.cancel()


def serve():
    model = SolarModel.load()
    write_lock = Lock()

    def send(message):
        with write_lock:
            print(json.dumps(message, ensure_ascii=False, separators=(",", ":")), flush=True)

    def load():
        try:
            writer = SolarWriter()
        except Exception:
            send({"writer": "unavailable"})
            return None
        send({"writer": "ready", "solarAdapter": writer.adapter is not None})
        return writer

    send({"ready": VERSION})
    # Only one generation can use the model. Fast record queries and additional
    # users keep getting grounded answers during startup or a slow generation.
    with ThreadPoolExecutor(max_workers=1) as executor:
        loading = executor.submit(load) if os.getenv("UMMUKULSU_LOCAL_LLM") == "true" else None
        busy = None
        for line in iter(lambda: sys.stdin.buffer.readline(65601), b""):
            if len(line) > 65600 or not line.endswith(b"\n"):
                return
            packet = json.loads(line)
            request_id = packet["id"]
            try:
                data = packet["data"]
                if data.get("mode") == "solar_math":
                    send({"id": request_id, "result": calculate(Calculation.model_validate(data))})
                    continue
                if data.get("mode") == "description":
                    draft = description(Description.model_validate(data))
                    send({"id": request_id, "result": {"description": draft}})
                    continue
                if data.get("mode") == "translate":
                    request = Translation.model_validate(data)
                    known = translate_known(request)
                    if known:
                        send({"id": request_id, "result": {"translation": known}})
                    elif not loading or not loading.done() or (busy and not busy.done()):
                        send({"id": request_id, "error": "busy" if loading else "rejected"})
                    elif loading.result():
                        busy = executor.submit(translate_message, loading.result(), request_id, request, send,
                                               min(15, packet["timeout"] / 1000 - 0.4))
                    else:
                        send({"id": request_id, "error": "rejected"})
                    continue
                turn = Turn.model_validate(data)
                result = respond(model, turn)
                seconds = min(1 if turn.live else 6, packet["timeout"] / 1000 - 1)
                if seconds >= (1 if turn.live else 2) and loading and loading.done() and (busy is None or busy.done()):
                    writer = loading.result()
                    if writer and (public := writer.solar_question(model, turn, result)):
                        busy = executor.submit(bounded_reply, request_id, result, send, seconds,
                                               partial(writer.explain, model, public))
                        continue
                    # A verified, authored response is ready. Don't delay
                    # hands-free playback for an optional prose rewrite.
                    if writer and not turn.live and (source := reference(model, turn, result)):
                        busy = executor.submit(compose, writer, request_id, turn.prompt, source, result, send, seconds)
                        continue
                send({"id": request_id, "result": result})
            except Exception:
                # Never echo an input, stack trace or business facts on failure.
                send({"id": request_id, "error": "rejected"})


if __name__ == "__main__":
    serve()
