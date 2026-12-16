import json
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path


ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
FRONTEND_URL = "http://127.0.0.1:5173/"
API_HEALTH_URL = "http://127.0.0.1:8000/health"
NEW_CONSOLE = getattr(subprocess, "CREATE_NEW_CONSOLE", 0)


def get_response(url: str) -> bytes | None:
    try:
        with urllib.request.urlopen(url, timeout=2) as response:
            return response.read()
    except (OSError, urllib.error.URLError, TimeoutError):
        return None


def service_ready(url: str) -> bool:
    response = get_response(url)
    if response is None:
        return False
    if url == API_HEALTH_URL:
        try:
            return json.loads(response).get("status") == "ok"
        except (json.JSONDecodeError, AttributeError):
            return False
    return b"<div id=\"root\">" in response


def port_is_open(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as connection:
        connection.settimeout(1)
        return connection.connect_ex(("127.0.0.1", port)) == 0


def wait_for_service(url: str, process: subprocess.Popen[bytes] | None) -> None:
    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        if service_ready(url):
            return
        if process is not None and process.poll() is not None:
            raise RuntimeError(
                f"A startup process exited early. Check its terminal window: {url}"
            )
        time.sleep(1)
    raise TimeoutError(f"Timed out waiting for the service at {url}")


def start_backend() -> subprocess.Popen[bytes] | None:
    if service_ready(API_HEALTH_URL):
        print("Backend is already running.")
        return None
    if port_is_open(8000):
        raise RuntimeError(
            "Port 8000 is occupied by a service that is not CodeGuard's API."
        )

    virtualenv_python = BACKEND / ".venv" / "Scripts" / "python.exe"
    python = str(virtualenv_python) if virtualenv_python.exists() else sys.executable
    print("Starting the CodeGuard API...")
    return subprocess.Popen(
        [
            python,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8000",
        ],
        cwd=BACKEND,
        creationflags=NEW_CONSOLE,
    )


def start_frontend() -> subprocess.Popen[bytes] | None:
    if service_ready(FRONTEND_URL):
        print("Frontend is already running.")
        return None
    if port_is_open(5173):
        raise RuntimeError(
            "Port 5173 is occupied by a service that is not CodeGuard's frontend."
        )
    if not (ROOT / "node_modules").is_dir():
        raise RuntimeError(
            "Frontend dependencies are missing. Run `npm.cmd install` in the "
            "project folder first."
        )

    command_prompt = os.environ.get("COMSPEC", "cmd.exe")
    print("Starting the CodeGuard frontend...")
    return subprocess.Popen(
        [
            command_prompt,
            "/k",
            "npm.cmd run dev -- --host 127.0.0.1",
        ],
        cwd=ROOT,
        creationflags=NEW_CONSOLE,
    )


def main() -> int:
    try:
        backend_process = start_backend()
        wait_for_service(API_HEALTH_URL, backend_process)

        frontend_process = start_frontend()
        wait_for_service(FRONTEND_URL, frontend_process)

        webbrowser.open(FRONTEND_URL)
        print(f"CodeGuard is ready: {FRONTEND_URL}")
        return 0
    except (OSError, RuntimeError, TimeoutError) as error:
        print(f"Could not launch CodeGuard: {error}", file=sys.stderr)
        if sys.stdin.isatty():
            input("Press Enter to close this window...")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
