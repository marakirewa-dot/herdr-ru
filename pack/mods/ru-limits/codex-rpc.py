import json
import os
import selectors
import subprocess
import time


def read_limits():
    installed = os.path.expanduser("~/.local/bin/codex")
    binary = installed if os.path.isfile(installed) else "codex"
    proc = subprocess.Popen(
        [binary, "app-server", "--listen", "stdio://"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    )
    try:
        def send(value):
            proc.stdin.write((json.dumps(value) + "\n").encode())
            proc.stdin.flush()

        send({"id": 1, "method": "initialize", "params": {
            "clientInfo": {"name": "herdr-ru", "title": "Herdr RU", "version": "0.1.0"},
        }})
        deadline = time.monotonic() + 12
        buffer = b""
        with selectors.DefaultSelector() as readable:
            readable.register(proc.stdout, selectors.EVENT_READ)
            while time.monotonic() < deadline and readable.select(max(0, deadline - time.monotonic())):
                data = os.read(proc.stdout.fileno(), 8192)
                if not data:
                    break
                buffer += data
                if len(buffer) > 1048576:
                    return {"error": "reply-too-large"}
                while b"\n" in buffer:
                    line, buffer = buffer.split(b"\n", 1)
                    try:
                        message = json.loads(line)
                    except ValueError:
                        continue
                    if message.get("id") == 1 and not message.get("error"):
                        send({"method": "initialized"})
                        send({"id": 2, "method": "account/rateLimits/read"})
                    elif message.get("id") in (1, 2):
                        return message.get("result") or {"error": "account-unavailable"}
        return {"error": "timeout"}
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=1)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()


if __name__ == "__main__":
    try:
        print(json.dumps(read_limits()))
    except (OSError, ValueError):
        print(json.dumps({"error": "unavailable"}))
