"""Private API subprocess. One JSON message per line, no network service."""

import json
import os
import sys
from functools import partial
from concurrent.futures import ThreadPoolExecutor
from threading import Lock, Timer, BoundedSemaphore
from time import monotonic

from .dialogue import Turn, selection
from .autopilot import Brief, Planning, advise, decide
from .document_qa import DocumentQuestion, answer_document
from .language import SolarWriter
from .knowledge import SolarQuestion, lookup
from .model import VERSION, SolarModel
from .solar_math import Calculation, calculate
from .services import Description, Translation, description, translate


def bounded_reply(key, result, send, seconds, operation):
    # Report failure at the deadline. Never publish a late completion.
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
        send({"writer": "ready", "solarAdapter": writer.adapter is not None,
              "solarKnowledge": writer.knowledge is not None})
        return writer

    send({"ready": VERSION})
    # One isolated writer. A real question can queue behind the welcome or
    # model startup. Expired jobs never start inference or return stale text.
    with ThreadPoolExecutor(max_workers=1) as executor:
        loading = executor.submit(load) if os.getenv("UMMUKULSU_LOCAL_LLM") == "true" else None
        capacity = BoundedSemaphore(4)

        def run(key, operation, deadline):
            try:
                writer = loading.result()
                remaining = deadline - monotonic()
                if writer and remaining > 0:
                    bounded_reply(key, {"unavailable": True}, send, remaining, partial(operation, writer))
                else:
                    send({"id": key, "result": {"unavailable": True}})
            finally:
                capacity.release()

        for line in iter(lambda: sys.stdin.buffer.readline(65601), b""):
            if len(line) > 65600 or not line.endswith(b"\n"):
                return
            packet = json.loads(line)
            request_id = packet["id"]
            try:
                data = packet["data"]
                mode = data.get("mode")
                if mode == "solar_math":
                    send({"id": request_id, "result": calculate(Calculation.model_validate(data))})
                    continue
                if mode == "select":
                    send({"id": request_id, "result": selection(Turn.model_validate(data))})
                    continue
                schema, operation = {
                    "solar_knowledge": (SolarQuestion, lookup),
                    "autopilot": (Planning, decide),
                    "executive_brief": (Brief, advise),
                    "document_qa": (DocumentQuestion, answer_document),
                    "translate": (Translation, translation),
                    "description": (Description, description),
                }.get(mode, (Turn, partial(generate, model)))
                request = schema.model_validate(data)
                if not loading:
                    send({"id": request_id, "result": {"unavailable": True}})
                elif not capacity.acquire(blocking=False):
                    send({"id": request_id, "error": "busy"})
                else:
                    executor.submit(run, request_id, partial(invoke, operation, request),
                                    monotonic() + min(27, packet["timeout"] / 1000 - 0.25))
            except Exception:
                send({"id": request_id, "error": "rejected"})


def invoke(operation, request, writer):
    return operation(writer, request)


def generate(model, writer, request):
    return writer.reply(model, request)


def translation(writer, request):
    return {"translation": translate(writer, request)}


if __name__ == "__main__":
    serve()
