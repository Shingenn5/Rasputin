"""VMware Workstation transport for the fixed Rasputin QA guest."""
import json
from pathlib import Path
import re
import subprocess
import threading
import secrets
import tempfile


VMX = Path(r"H:\VMs\Rasputin-QA\Rasputin-QA.vmx")
VMRUN = Path(r"C:\Program Files\VMware\VMware Workstation\vmrun.exe")


class Blocked(Exception):
    """Safe, operator-facing failure without command output."""


def credentials():
    script = r"""
    $ErrorActionPreference = 'Stop'
    $dir = Join-Path $HOME 'AppData\Local\Rasputin-QA-Setup'
    $vm = Import-Clixml (Join-Path $dir 'vm.clixml')
    $guest = Import-Clixml (Join-Path $dir 'guest.clixml')
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    ConvertTo-Json -Compress @($vm.GetNetworkCredential().Password,
      $guest.UserName, $guest.GetNetworkCredential().Password)
    """
    result = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
                            capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW, timeout=15)
    if result.returncode:
        raise Blocked("Check the Windows user’s encrypted VMware and guest credentials.")
    return json.loads(result.stdout)


class VMware:
    def __init__(self):
        if not VMX.is_file() or not VMRUN.is_file():
            raise Blocked("Rasputin-QA or VMware Workstation is missing.")
        self.key, self.user, self.password = credentials()

    def run(self, command, *args, timeout=90):
        try:
            from winpty import PtyProcess
        except ImportError:
            raise Blocked("Install pywinpty in the board environment.") from None
        options = [] if command == "checkToolsState" else ["-gu", self.user]
        proc = PtyProcess.spawn([str(VMRUN), "-T", "ws", *options, command, str(VMX), *map(str, args)],
                                dimensions=(30, 240))
        timer = threading.Timer(timeout, proc.terminate)
        timer.start()
        output = ""
        prompts = {"encrypted virtual machine password:": self.key,
                   "guest password:": self.password}
        try:
            while True:
                try:
                    chunk = proc.read()
                except EOFError:
                    break
                if not chunk:
                    break
                output = (output + chunk)[-4096:]
                plain = re.sub(r"\x1b\[[0-9;?]*[a-zA-Z]", "", output).lower()
                for prompt in tuple(prompts):
                    if prompt in plain:
                        proc.write(prompts.pop(prompt) + "\r")
                        output = ""
                        break
            status = proc.wait()
            if status and not (command == "checkToolsState" and "unknown" in output.lower()):
                raise Blocked(f"VMware {command} failed. Check Tools, guest login and credentials.")
            return re.sub(r"\x1b\[[0-9;?]*[a-zA-Z]", "", output).strip()
        finally:
            timer.cancel()
            proc.close()

    def ready(self):
        if "running" not in self.run("checkToolsState").lower().splitlines():
            raise Blocked("VMware Tools is not running in Rasputin-QA. Start Tools and retry VM QA.")

    def compare(self, root, revision, screen, folder):
        import msvcrt
        from scripts.review_jobs import archive
        with (folder.parent / "vm.lock").open("a+b") as lock:
            try:
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            except OSError:
                raise Blocked("Another idea is using Rasputin-QA. Retry once it finishes.") from None
            with tempfile.TemporaryDirectory() as tmp:
                token = secrets.token_hex(12)
                guest = "C:\\RasQA\\job-" + token
                self.run("createDirectoryInGuest", guest)
                self.run("copyFileFromHostToGuest", Path(__file__).with_name("review_guest.ps1"),
                         guest + "\\review_guest.ps1")
                for label, ref in zip(("before", "after"), (revision[1], revision[3])):
                    path = Path(tmp) / (label + ".zip")
                    archive(root, ref, path)
                    self.run("copyFileFromHostToGuest", path, guest + "\\" + path.name, timeout=300)
                self.run("runProgramInGuest", "-interactive",
                         r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe",
                         "-NoProfile", "-NonInteractive", "-File", guest + "\\review_guest.ps1",
                         screen, token, timeout=2400)
                report = Path(tmp) / "result.json"
                self.run("copyFileFromGuestToHost", guest + "\\result.json", report)
                data = json.loads(report.read_text(encoding="utf-8-sig"))
                if data.get("token") != token or data.get("machine") != "RASPUTIN-QA":
                    raise Blocked("Guest identity or run identifier mismatch.")
                if data.get("state") != "passed":
                    stage = data.get("state")
                    if stage not in ("prerequisites", "dependencies", "build", "desktop", "skydive"):
                        stage = "unknown"
                    raise Blocked(f"Guest stopped at {stage}. Check the unlocked QA session.")
                for label in ("before", "after"):
                    image = folder / ("vm-" + label + ".png")
                    self.run("copyFileFromGuestToHost", guest + "\\" + label + ".png", image)
                    if not 1024 < image.stat().st_size < 12_000_000 or not image.read_bytes().startswith(b"\x89PNG\r\n\x1a\n"):
                        raise Blocked("Guest screenshot is missing or invalid.")
                return "Guest reported Chat → Settings → Chat and composer focus on both builds."
