"""Single-use, resource-bounded text extraction. No provider, app credentials or disk output."""
import json
import sys


def main():
    if sys.platform.startswith("linux"):
        import resource
        memory = 512 * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (memory, memory))
        resource.setrlimit(resource.RLIMIT_CPU, (7, 8))
        resource.setrlimit(resource.RLIMIT_FSIZE, (0, 0))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    from .documents import extract, DocumentError
    try:
        sections = extract(sys.stdin.buffer.read(8388609), sys.argv[1])
        result = {"sections": sections}
    except DocumentError as error:
        result = {"error": error.code}
    except MemoryError:
        result = {"error": "DOCUMENT_TOO_LARGE"}
    except Exception:
        result = {"error": "INVALID_DOCUMENT"}
    sys.stdout.buffer.write(json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode())


if __name__ == "__main__":
    main()
