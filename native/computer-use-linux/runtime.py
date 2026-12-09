#!/usr/bin/env python3
"""Phasor Linux Computer Use persistent stdio JSON-RPC runtime.

Supports AT-SPI2 accessibility tree inspection (via pyatspi when installed),
X11 window/input control (wmctrl/xdotool/import/scrot), and Wayland helpers
(grim/wtype) when running under Wayland.
"""

import base64
import json
import os
import shutil
import subprocess
import sys
import tempfile
from typing import Any, Dict, List, Optional


def is_wayland() -> bool:
    return bool(os.environ.get("WAYLAND_DISPLAY"))


def run_cmd(cmd: List[str], timeout: float = 8.0) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, check=False)


def list_windows(include_minimized: bool = False) -> List[Dict[str, Any]]:
    windows: List[Dict[str, Any]] = []
    if shutil.which("wmctrl"):
        res = run_cmd(["wmctrl", "-lpG"])
        if res.returncode == 0:
            active_wid = None
            if shutil.which("xdotool"):
                act = run_cmd(["xdotool", "getactivewindow"])
                if act.returncode == 0 and act.stdout.strip().isdigit():
                    active_wid = int(act.stdout.strip())
            for line in res.stdout.splitlines():
                parts = line.split(None, 8)
                if len(parts) < 9:
                    continue
                try:
                    wid = int(parts[0], 16)
                    pid = int(parts[2])
                    x, y, w, h = int(parts[3]), int(parts[4]), int(parts[5]), int(parts[6])
                    title = parts[8].strip()
                except ValueError:
                    continue
                if not title:
                    continue
                proc_name = ""
                try:
                    with open(f"/proc/{pid}/comm", "r", encoding="utf-8") as fh:
                        proc_name = fh.read().strip()
                except OSError:
                    proc_name = f"pid-{pid}"
                windows.append(
                    {
                        "hwnd": wid,
                        "pid": pid,
                        "processName": proc_name,
                        "title": title,
                        "bounds": {"x": x, "y": y, "width": w, "height": h},
                        "isForeground": active_wid == wid,
                        "isMinimized": False,
                    }
                )
    return windows


def focus_window(hwnd: int) -> bool:
    if shutil.which("wmctrl"):
        res = run_cmd(["wmctrl", "-i", "-a", hex(hwnd)])
        if res.returncode == 0:
            return True
    if shutil.which("xdotool"):
        res = run_cmd(["xdotool", "windowactivate", "--sync", str(hwnd)])
        return res.returncode == 0
    return False


def get_ui_tree(hwnd: int, max_depth: int = 5, max_nodes: int = 250) -> Dict[str, Any]:
    lines: List[str] = []
    nodes: List[Dict[str, Any]] = []
    title = ""

    target_pid: Optional[int] = None
    for w in list_windows(True):
        if w["hwnd"] == hwnd:
            target_pid = int(w["pid"])
            title = str(w["title"])
            break

    try:
        import pyatspi  # type: ignore

        desktop = pyatspi.Registry.getDesktop(0)
        root = None
        for app in desktop:
            if app is None:
                continue
            try:
                if target_pid is not None and app.get_process_id() == target_pid:
                    root = app
                    break
            except Exception:
                continue

        if root is not None:
            queue = [(root, 0)]
            while queue and len(nodes) < max_nodes:
                acc, depth = queue.pop(0)
                try:
                    role = acc.getRoleName() or "Control"
                    name = (acc.name or "").replace("\n", " ").strip()
                    x = y = w = h = 0
                    try:
                        comp = acc.queryComponent()
                        ext = comp.getExtents(pyatspi.DESKTOP_COORDS)
                        x, y, w, h = int(ext.x), int(ext.y), max(0, int(ext.width)), max(0, int(ext.height))
                    except Exception:
                        pass
                    ref_id = f"u{len(nodes) + 1}"
                    cx, cy = x + w // 2, y + h // 2
                    indent = "  " * depth
                    lines.append(f'{indent}[{ref_id}] {role} "{name}" (x={cx}, y={cy}, {w}x{h})')
                    nodes.append(
                        {
                            "ref": ref_id,
                            "role": role,
                            "name": name,
                            "bounds": {"x": x, "y": y, "width": w, "height": h},
                        }
                    )
                    if depth < max_depth:
                        for i in range(acc.childCount):
                            child = acc.getChildAtIndex(i)
                            if child is not None:
                                queue.append((child, depth + 1))
                except Exception:
                    continue
    except ImportError:
        lines.append(f'[u1] Window "{title}" (pyatspi not installed; install python3-pyatspi for AT-SPI2 tree)')

    return {
        "hwnd": hwnd,
        "windowTitle": title,
        "nodeCount": len(nodes),
        "treeText": "\n".join(lines),
        "nodes": nodes,
    }


def capture_screenshot(hwnd: Optional[int], region: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
        out_path = tmp.name

    try:
        captured = False
        if is_wayland() and shutil.which("grim"):
            cmd = ["grim"]
            if region:
                cmd += ["-g", f"{int(region['x'])},{int(region['y'])} {int(region['width'])}x{int(region['height'])}"]
            cmd.append(out_path)
            captured = run_cmd(cmd).returncode == 0
        elif shutil.which("import"):
            cmd = ["import"]
            if hwnd:
                cmd += ["-window", hex(hwnd)]
            else:
                cmd += ["-window", "root"]
            if region:
                cmd += ["-crop", f"{int(region['width'])}x{int(region['height'])}+{int(region['x'])}+{int(region['y'])}"]
            cmd.append(out_path)
            captured = run_cmd(cmd).returncode == 0
        elif shutil.which("scrot"):
            cmd = ["scrot", "-o", out_path]
            captured = run_cmd(cmd).returncode == 0

        if not captured or not os.path.exists(out_path):
            raise RuntimeError("No supported Linux screenshot tool found (install grim, imagemagick import, or scrot)")

        with open(out_path, "rb") as fh:
            raw = fh.read()
        return {
            "base64": base64.b64encode(raw).decode("ascii"),
            "width": int(region["width"]) if region else 0,
            "height": int(region["height"]) if region else 0,
            "scaleFactor": 1,
        }
    finally:
        try:
            os.unlink(out_path)
        except OSError:
            pass


def mouse_click(x: int, y: int, button: str = "left", click_count: int = 1) -> bool:
    btn_num = "3" if button == "right" else "2" if button == "middle" else "1"
    if shutil.which("xdotool"):
        res = run_cmd(["xdotool", "mousemove", str(x), str(y), "click", "--repeat", str(max(1, click_count)), btn_num])
        return res.returncode == 0
    return False


def type_text(text: str) -> bool:
    if is_wayland() and shutil.which("wtype"):
        return run_cmd(["wtype", text]).returncode == 0
    if shutil.which("xdotool"):
        return run_cmd(["xdotool", "type", "--clearmodifiers", "--", text]).returncode == 0
    return False


def send_hotkey(keys: List[str]) -> bool:
    if not keys:
        return False
    chord = "+".join(keys)
    if shutil.which("xdotool"):
        return run_cmd(["xdotool", "key", chord]).returncode == 0
    return False


def mouse_scroll(x: int, y: int, delta_y: int) -> bool:
    if shutil.which("xdotool"):
        btn = "5" if delta_y >= 0 else "4"
        steps = max(1, min(10, abs(delta_y) // 120 or 1))
        res = run_cmd(["xdotool", "mousemove", str(x), str(y), "click", "--repeat", str(steps), btn])
        return res.returncode == 0
    return False


def handle(req: Dict[str, Any]) -> Dict[str, Any]:
    req_id = str(req.get("id", ""))
    op = str(req.get("op", ""))
    p = req.get("params") or {}
    try:
        if op == "listWindows":
            return {"id": req_id, "ok": True, "result": list_windows(bool(p.get("includeMinimized", False)))}
        if op == "focusWindow":
            return {"id": req_id, "ok": True, "result": focus_window(int(p.get("hwnd", 0)))}
        if op == "getUiTree":
            return {
                "id": req_id,
                "ok": True,
                "result": get_ui_tree(int(p.get("hwnd", 0)), int(p.get("maxDepth", 5)), int(p.get("maxNodes", 250))),
            }
        if op == "screenshot":
            return {
                "id": req_id,
                "ok": True,
                "result": capture_screenshot(p.get("hwnd"), p.get("region")),
            }
        if op == "click":
            return {
                "id": req_id,
                "ok": True,
                "result": mouse_click(int(p.get("x", 0)), int(p.get("y", 0)), str(p.get("button", "left")), int(p.get("clickCount", 1))),
            }
        if op == "type":
            return {"id": req_id, "ok": True, "result": type_text(str(p.get("text", "")))}
        if op == "hotkey":
            return {"id": req_id, "ok": True, "result": send_hotkey([str(k) for k in (p.get("keys") or [])])}
        if op == "scroll":
            return {
                "id": req_id,
                "ok": True,
                "result": mouse_scroll(int(p.get("x", 0)), int(p.get("y", 0)), int(p.get("deltaY", 120))),
            }
        return {"id": req_id, "ok": False, "error": f"Unsupported op: {op}"}
    except Exception as exc:
        return {"id": req_id, "ok": False, "error": str(exc)}


def main() -> None:
    if "--smoke-test" in sys.argv:
        print(
            json.dumps(
                {
                    "ok": True,
                    "driver": "linux-atspi",
                    "wayland": is_wayland(),
                    "hasWmctrl": bool(shutil.which("wmctrl")),
                    "hasXdotool": bool(shutil.which("xdotool")),
                    "hasGrim": bool(shutil.which("grim")),
                }
            ),
            flush=True,
        )
        return

    for line in sys.stdin:
        raw = line.strip()
        if not raw:
            continue
        try:
            req = json.loads(raw)
        except json.JSONDecodeError as exc:
            print(json.dumps({"id": "", "ok": False, "error": f"Invalid JSON: {exc}"}), flush=True)
            continue
        print(json.dumps(handle(req)), flush=True)


if __name__ == "__main__":
    main()
