"""登录态本地快照：保存/恢复（基于 Chromium CDP，不依赖 Playwright）。

边界：
- 只处理 zto.com 及其子域的 cookie / localStorage / sessionStorage；
- 不保存账号密码、验证码，不调用登录接口，不伪造服务端认证；
- 只写本机 %LOCALAPPDATA%\\AIspider\\zhongtong\\login-state.json，原子写并收紧权限；
- 日志只写数量、域名、关键 cookie 名称的布尔值，绝不写 cookie 或存储的值。
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import logging
import os
from pathlib import Path
import socket
import struct
import threading
import time
from urllib.parse import urlsplit
import urllib.request

logger = logging.getLogger(__name__)

DEFAULT_DOMAIN_FILTER = "zto.com"
DEFAULT_CRITICAL_NAMES = ("OFFICIAL_TOKEN", "customerId", "userid")
STATE_PATH = Path(os.environ.get("LOCALAPPDATA") or str(Path.home())) / "AIspider" / "zhongtong" / "login-state.json"
AUTOSAVE_INTERVAL = 20.0

RESTORE_STORAGE_TEMPLATE = """
(() => {
  const data = %s;
  const origin = location.origin;
  try {
    const ls = (data.local && data.local[origin]) || {};
    for (const k in ls) {
      if (localStorage.getItem(k) === null) localStorage.setItem(k, ls[k]);
    }
    const ss = (data.session && data.session[origin]) || {};
    for (const k in ss) {
      if (sessionStorage.getItem(k) === null) sessionStorage.setItem(k, ss[k]);
    }
  } catch (e) {}
})();
"""

LOCAL_STORAGE_JS = """
() => {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    out[k] = localStorage.getItem(k);
  }
  return out;
}
"""

SESSION_STORAGE_JS = """
() => {
  const out = {};
  for (let i = 0; i < sessionStorage.length; i++) {
    const k = sessionStorage.key(i);
    out[k] = sessionStorage.getItem(k);
  }
  return out;
}
"""


def domain_matches(host, domain_filter=DEFAULT_DOMAIN_FILTER):
    """仅匹配目标域本身或其子域，避免 evilzto.com 之类被误收录。"""
    h = (host or "").strip().lower().lstrip(".")
    f = (domain_filter or "").strip().lower().lstrip(".")
    if not h or not f:
        return False
    return h == f or h.endswith("." + f)


def origin_matches(origin, domain_filter=DEFAULT_DOMAIN_FILTER):
    try:
        return domain_matches(urlsplit(origin).hostname, domain_filter)
    except ValueError:
        return False


class CdpError(RuntimeError):
    pass


class _WebSocket:
    """最小 RFC6455 客户端，仅用于本机 127.0.0.1 的 Chromium 调试端点。"""

    def __init__(self, host, port, path, timeout=8.0):
        self.sock = socket.create_connection((host, port), timeout)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        request = (
            f"GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\nUpgrade: websocket\r\n"
            f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(request.encode("ascii"))
        raw = b""
        while b"\r\n\r\n" not in raw:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise CdpError("浏览器调试连接在握手阶段关闭")
            raw += chunk
        head, self.buffer = raw.split(b"\r\n\r\n", 1)
        lines = head.decode("latin1").split("\r\n")
        if len(lines) < 1 or " 101 " not in lines[0] + " ":
            raise CdpError("浏览器调试连接握手失败")
        headers = {}
        for line in lines[1:]:
            if ":" in line:
                name, value = line.split(":", 1)
                headers[name.strip().lower()] = value.strip()
        expected = base64.b64encode(
            hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode("ascii")).digest()
        ).decode("ascii")
        if headers.get("sec-websocket-accept") != expected:
            raise CdpError("浏览器调试连接握手校验失败")
        self.next_id = 0

    def _send_frame(self, opcode, payload):
        length = len(payload)
        header = bytearray([0x80 | opcode])
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header += struct.pack("!H", length)
        else:
            header.append(0x80 | 127)
            header += struct.pack("!Q", length)
        mask = os.urandom(4)
        header += mask
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(bytes(header) + masked)

    def _read(self, size):
        while len(self.buffer) < size:
            chunk = self.sock.recv(max(4096, size - len(self.buffer)))
            if not chunk:
                raise CdpError("浏览器调试连接已断开")
            self.buffer += chunk
        data, self.buffer = self.buffer[:size], self.buffer[size:]
        return data

    def recv_text(self):
        fragments = b""
        while True:
            first, second = self._read(2)
            final, opcode = first & 0x80, first & 0x0F
            masked, length = second & 0x80, second & 0x7F
            if length == 126:
                length = struct.unpack("!H", self._read(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._read(8))[0]
            if length > 64 * 1024 * 1024:
                raise CdpError("浏览器调试响应过大")
            mask = self._read(4) if masked else None
            data = self._read(length)
            if mask:
                data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
            if opcode == 0x9:
                self._send_frame(0xA, data)
                continue
            if opcode == 0xA:
                continue
            if opcode == 0x8:
                raise CdpError("浏览器调试连接已关闭")
            fragments += data
            if final:
                return fragments.decode("utf-8", "replace")

    def call(self, method, params=None):
        self.next_id += 1
        want = self.next_id
        self._send_frame(0x1, json.dumps({"id": want, "method": method, "params": params or {}}).encode("utf-8"))
        while True:
            message = json.loads(self.recv_text())
            if message.get("id") != want:
                continue
            if "error" in message:
                raise CdpError(f"{method} 失败：{message['error'].get('message', '未知错误')}")
            return message.get("result", {})

    def close(self):
        try:
            self._send_frame(0x8, b"")
        except OSError:
            pass
        try:
            self.sock.close()
        except OSError:
            pass


def cdp_cookie_params(cookie):
    """只保留 CDP CookieParam 认识的字段；会话级 expires<=0 时省略 expires。"""
    allowed = ("name", "value", "url", "domain", "path", "secure", "httpOnly", "sameSite", "priority")
    params = {k: cookie[k] for k in allowed if k in cookie and cookie[k] is not None}
    expires = cookie.get("expires")
    if isinstance(expires, (int, float)) and expires > 0:
        params["expires"] = expires
    same_site = params.get("sameSite")
    if isinstance(same_site, str):
        params["sameSite"] = {"strict": "Strict", "lax": "Lax", "none": "None"}.get(
            same_site.lower(), same_site
        )
    if not params.get("url"):
        params.setdefault("domain", cookie.get("domain", ""))
        params.setdefault("path", cookie.get("path") or "/")
    return params


class CdpPage:
    def __init__(self, context, target):
        self.context = context
        self.target = target
        self.closed = False

    def is_closed(self):
        return self.closed

    def evaluate(self, expression):
        text = str(expression).strip()
        if text.startswith(("()=>", "() =>", "function", "async ")):
            text = f"({text})()"
        result = self.context._page_ws(self.target).call(
            "Runtime.evaluate",
            {"expression": text, "returnByValue": True, "awaitPromise": False},
        )
        if "exceptionDetails" in result:
            raise CdpError("页面脚本执行失败")
        return result.get("result", {}).get("value")


class CdpContext:
    """把 Chromium 调试端口包装成与备份模块一致的 ctx 接口。"""

    def __init__(self, port, browser_ws_path, ws_factory=_WebSocket, targets_fetcher=None):
        self.port = port
        self._ws_factory = ws_factory
        self._targets_fetcher = targets_fetcher or self._fetch_targets
        self._browser = ws_factory("127.0.0.1", port, browser_ws_path)
        self._page_sockets = {}

    def _fetch_targets(self):
        url = f"http://127.0.0.1:{self.port}/json/list"
        with urllib.request.urlopen(url, timeout=5) as response:
            return json.loads(response.read().decode("utf-8"))

    def _targets(self):
        try:
            targets = self._targets_fetcher()
        except Exception as exc:  # noqa: BLE001
            raise CdpError(f"读取页面列表失败：{exc}") from exc
        return [t for t in targets if t.get("type") == "page" and t.get("webSocketDebuggerUrl")]

    @property
    def pages(self):
        return [CdpPage(self, target) for target in self._targets()]

    def _page_ws(self, target):
        url = target.get("webSocketDebuggerUrl") or ""
        path = urlsplit(url).path or "/"
        key = (self.port, path)
        ws = self._page_sockets.get(key)
        if ws is None:
            ws = self._ws_factory("127.0.0.1", self.port, path)
            self._page_sockets[key] = ws
        return ws

    def cookies(self):
        return self._browser.call("Storage.getCookies").get("cookies", [])

    def add_cookies(self, cookies):
        params = [cdp_cookie_params(c) for c in cookies if c.get("name")]
        if params:
            self._browser.call("Storage.setCookies", {"cookies": params})

    def add_init_script(self, script=None, *, source=None):
        text = script if script is not None else source
        if not text:
            return
        for target in self._targets():
            ws = self._page_ws(target)
            ws.call("Page.enable")
            ws.call("Page.addScriptToEvaluateOnNewDocument", {"source": text})

    def navigate(self, url):
        targets = self._targets()
        if not targets:
            raise CdpError("未找到可导航的页面")
        blank = [t for t in targets if t.get("url") == "about:blank"]
        self._page_ws((blank or targets)[0]).call("Page.navigate", {"url": url})

    def close(self):
        sockets = [self._browser, *self._page_sockets.values()]
        self._page_sockets.clear()
        for ws in sockets:
            try:
                ws.close()
            except Exception:  # noqa: BLE001
                pass


def read_devtools_port(profile_dir, timeout=8.0):
    """等待浏览器写出 DevToolsActivePort，返回 (端口, 浏览器 WebSocket 路径)。"""
    port_file = Path(profile_dir) / "DevToolsActivePort"
    deadline = time.monotonic() + timeout
    while True:
        try:
            lines = port_file.read_text(encoding="utf-8").splitlines()
        except OSError:
            lines = []
        if len(lines) >= 2 and lines[0].strip().isdigit() and lines[1].strip().startswith("/"):
            return int(lines[0].strip()), lines[1].strip()
        if time.monotonic() >= deadline:
            raise CdpError("未能读取专用浏览器调试端口")
        time.sleep(0.1)


def connect_context(profile_dir, timeout=8.0, **kwargs):
    deadline = time.monotonic() + timeout
    last_exc = None
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise last_exc or CdpError("未能连接专用浏览器调试端口")
        port, path = read_devtools_port(profile_dir, remaining)
        try:
            return CdpContext(port, path, **kwargs)
        except OSError as exc:
            last_exc = exc
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise
            time.sleep(min(0.1, remaining))


def _restrict_permissions(path, emit):
    """Windows 下把快照 ACL 收紧为仅当前用户可读写。"""
    if os.name != "nt":
        try:
            os.chmod(path, 0o600)
        except OSError as exc:
            emit(f"登录状态文件权限收紧失败：{exc}")
        return
    try:
        import ntsecuritycon
        import win32api
        import win32security

        user = win32security.GetTokenInformation(
            win32security.OpenProcessToken(win32api.GetCurrentProcess(), win32security.TOKEN_QUERY),
            win32security.TokenUser,
        )[0]
        dacl = win32security.ACL()
        dacl.AddAccessAllowedAce(win32security.ACL_REVISION, ntsecuritycon.FILE_ALL_ACCESS, user)
        win32security.SetNamedSecurityInfo(
            str(path),
            win32security.SE_FILE_OBJECT,
            win32security.DACL_SECURITY_INFORMATION | win32security.PROTECTED_DACL_SECURITY_INFORMATION,
            None,
            None,
            dacl,
            None,
        )
    except Exception as exc:  # noqa: BLE001
        emit(f"登录状态文件权限收紧失败：{exc}")


def _dpapi_call(data, protect):
    """调用当前用户 DPAPI 加/解密；失败抛错，不回落明文。"""
    import ctypes
    from ctypes import wintypes

    class _Blob(ctypes.Structure):
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]

    crypt32 = ctypes.windll.crypt32
    kernel32 = ctypes.windll.kernel32
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    kernel32.LocalFree.restype = ctypes.c_void_p
    buf = ctypes.create_string_buffer(data, len(data))
    blob_in = _Blob(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char)))
    blob_out = _Blob()
    func = crypt32.CryptProtectData if protect else crypt32.CryptUnprotectData
    func.restype = wintypes.BOOL
    ok = func(ctypes.byref(blob_in), None, None, None, None, 0, ctypes.byref(blob_out))
    if not ok:
        raise OSError(f"DPAPI {'加密' if protect else '解密'}失败：{ctypes.GetLastError()}")
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        kernel32.LocalFree(blob_out.pbData)


def _write_snapshot(state_path, payload, log):
    """原子写快照；Windows 下用 DPAPI 加密为信封格式，非 Windows 保持明文。"""
    state_path = Path(state_path)
    state_path.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    if os.name == "nt":
        content = json.dumps(
            {
                "version": 2,
                "encrypted": "dpapi",
                "data": base64.b64encode(_dpapi_call(raw, True)).decode("ascii"),
            },
            ensure_ascii=False,
        )
    else:
        content = raw.decode("utf-8")
    temp = state_path.with_name(state_path.name + ".tmp")
    try:
        with open(temp, "w", encoding="utf-8") as handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        _restrict_permissions(temp, log)
        os.replace(temp, state_path)
    except Exception:
        try:
            temp.unlink()
        except OSError:
            pass
        raise


def _decode_snapshot_text(text):
    """解析快照文本，返回 (载荷, 是否加密信封)。"""
    data = json.loads(text)
    if not isinstance(data, dict):
        raise ValueError("快照格式不是对象")
    if data.get("encrypted") == "dpapi":
        if os.name != "nt":
            raise ValueError("当前系统不支持解密登录态快照")
        encoded = data.get("data")
        if not isinstance(encoded, str) or not encoded:
            raise ValueError("加密快照缺少数据")
        payload = json.loads(_dpapi_call(base64.b64decode(encoded, validate=True), False).decode("utf-8"))
        if not isinstance(payload, dict):
            raise ValueError("快照格式不是对象")
        return payload, True
    return data, False


def read_login_snapshot(state_path):
    """读取并解密登录态快照载荷（不写日志、不输出值）。"""
    payload, _ = _decode_snapshot_text(Path(state_path).read_text(encoding="utf-8"))
    return payload


def save_login_state(
    ctx,
    state_path,
    domain_filter=DEFAULT_DOMAIN_FILTER,
    critical_names=DEFAULT_CRITICAL_NAMES,
    log=None,
):
    log = log or logger.info
    if ctx is None:
        log("保存登录状态失败：浏览器上下文不可用")
        return {"ok": False, "error": "ctx is None"}

    try:
        all_cookies = ctx.cookies()
    except Exception as exc:  # noqa: BLE001
        log(f"保存登录状态失败（读取 cookie）：{exc}")
        return {"ok": False, "error": str(exc)}

    local_storage = {}
    session_storage = {}
    try:
        pages = [p for p in ctx.pages if not p.is_closed()]
    except Exception:  # noqa: BLE001
        pages = []
    for page in pages:
        try:
            origin = page.evaluate("() => location.origin")
            if not isinstance(origin, str) or not origin_matches(origin, domain_filter):
                continue
            local = page.evaluate(LOCAL_STORAGE_JS)
            if isinstance(local, dict) and local:
                local_storage[origin] = local
            sess = page.evaluate(SESSION_STORAGE_JS)
            if isinstance(sess, dict) and sess:
                session_storage[origin] = sess
        except Exception:  # noqa: BLE001
            continue

    cookies = [c for c in all_cookies if domain_matches(c.get("domain"), domain_filter)]
    if not cookies and not local_storage and not session_storage:
        message = f"保存登录状态失败：当前没有读取到 {domain_filter} 的 cookie，请确认已在浏览器中登录"
        log(message)
        return {"ok": False, "error": message}

    payload = {
        "saved_at": int(time.time()),
        "cookies": cookies,
        "local_storage": local_storage,
        "session_storage": session_storage,
    }
    state_path = Path(state_path)
    try:
        _write_snapshot(state_path, payload, log)
    except Exception as exc:  # noqa: BLE001
        log(f"写入登录状态失败（{state_path}）：{exc}")
        return {"ok": False, "error": str(exc)}

    domains = sorted({c.get("domain") or "" for c in cookies})
    booleans = {name: any(c.get("name") == name for c in cookies) for name in critical_names}
    summary = {
        "ok": True,
        "path": str(state_path),
        "encrypted": os.name == "nt",
        "cookie_count": len(cookies),
        "domains": domains,
        "critical_found": [name for name, found in booleans.items() if found],
        "has_official_token": booleans.get("OFFICIAL_TOKEN", False),
        "saved_at": payload["saved_at"],
    }
    flags = "，".join(f"{name}={value}" for name, value in booleans.items())
    log(
        f"登录状态已保存到本地（cookie 数量 {len(cookies)}，域名 {','.join(domains)}，"
        f"关键 cookie 布尔值 {flags}）"
    )
    return summary


def load_login_state(
    ctx,
    state_path,
    domain_filter=DEFAULT_DOMAIN_FILTER,
    critical_names=DEFAULT_CRITICAL_NAMES,
    log=None,
):
    log = log or logger.info
    if ctx is None:
        log("恢复登录状态失败：浏览器上下文不可用")
        return {"ok": False, "error": "ctx is None"}
    state_path = Path(state_path)
    if not state_path.is_file():
        log("未找到本地登录状态快照，跳过恢复")
        return {"ok": True, "skipped": "snapshot not found"}

    try:
        data, encrypted = _decode_snapshot_text(state_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        log(f"读取登录状态快照失败：{exc}")
        return {"ok": False, "error": str(exc)}
    if not encrypted and os.name == "nt":
        try:
            _write_snapshot(state_path, data, log)
            log("旧登录状态快照明文已加密迁移")
        except Exception as exc:  # noqa: BLE001
            log(f"旧登录状态快照加密迁移失败：{exc}")

    cookies = [c for c in data.get("cookies", []) if domain_matches(c.get("domain"), domain_filter)]
    restored_count = 0
    has_official_token = False
    failed = False

    if cookies:
        try:
            existing = {
                (c.get("name"), c.get("domain"), c.get("path"))
                for c in ctx.cookies()
                if domain_matches(c.get("domain"), domain_filter)
            }
        except Exception as exc:  # noqa: BLE001
            log(f"恢复登录状态失败（读取现有 cookie）：{exc}")
            return {"ok": False, "error": str(exc)}
        missing = [c for c in cookies if (c.get("name"), c.get("domain"), c.get("path")) not in existing]
        names_existing = {key[0] for key in existing}
        names_missing = {c.get("name") for c in missing}
        has_official_token = "OFFICIAL_TOKEN" in names_existing or "OFFICIAL_TOKEN" in names_missing
        if missing:
            try:
                ctx.add_cookies(missing)
                restored_count = len(missing)
            except Exception as exc:  # noqa: BLE001
                failed = True
                log(f"恢复登录状态失败（写入 cookie）：{exc}")
        critical_flags = {
            name: (name in names_existing or name in names_missing) for name in critical_names
        }
        flags = "，".join(f"{name}={value}" for name, value in critical_flags.items())
        if not failed:
            log(
                f"登录状态恢复：补回 cookie 数量 {restored_count}，"
                f"已存在 cookie 数量 {len(existing)}，关键 cookie 布尔值 {flags}"
            )

    local = {
        origin: values
        for origin, values in (data.get("local_storage") or {}).items()
        if origin_matches(origin, domain_filter) and isinstance(values, dict)
    }
    if not local and isinstance(data.get("origins"), list):
        for origin in data["origins"]:
            key = origin.get("origin") or ""
            if not origin_matches(key, domain_filter):
                continue
            local[key] = {
                item.get("name"): item.get("value")
                for item in origin.get("localStorage", [])
                if isinstance(item, dict) and item.get("name") is not None
            }
    session = {
        origin: values
        for origin, values in (data.get("session_storage") or {}).items()
        if origin_matches(origin, domain_filter) and isinstance(values, dict)
    }
    if local or session:
        script = RESTORE_STORAGE_TEMPLATE % json.dumps(
            {"local": local, "session": session}, ensure_ascii=False
        )
        try:
            ctx.add_init_script(script=script)
        except Exception as exc:  # noqa: BLE001
            failed = True
            log(f"恢复本地存储失败：{exc}")

    if not failed:
        log(
            f"登录状态恢复完成（本地存储 origin 数量 {len(local)}，会话存储 origin 数量 {len(session)}）"
        )
    return {
        "ok": not failed,
        "restored_cookie_count": restored_count,
        "has_official_token": has_official_token,
        "state_path": str(state_path),
    }


def clear_login_state(state_path=STATE_PATH, log=None):
    log = log or logger.info
    state_path = Path(state_path)
    try:
        state_path.unlink()
    except FileNotFoundError:
        log("本地登录状态快照不存在，无需清除")
        return False
    except OSError as exc:
        log(f"清除登录状态快照失败：{exc}")
        return False
    log("本地登录状态快照已清除，下次冷启动需重新登录")
    return True


class LoginStateSaver:
    """登录确认后立即保存，之后每 interval 秒保存，退出前再保存一次。"""

    def __init__(
        self,
        profile_dir,
        state_path=STATE_PATH,
        interval=AUTOSAVE_INTERVAL,
        log=None,
        opener=connect_context,
        saver=None,
    ):
        self.profile_dir = Path(profile_dir)
        self.state_path = Path(state_path)
        self.interval = interval
        self._emit = log or logger.info
        self._opener = opener
        self._saver = saver or save_login_state
        self._event = threading.Event()
        self._thread = None
        self._lock = threading.Lock()

    def save_once(self):
        with self._lock:
            try:
                ctx = self._opener(self.profile_dir)
            except Exception as exc:  # noqa: BLE001
                self._emit(f"保存登录状态失败（无法连接专用浏览器）：{exc}")
                return {"ok": False, "error": str(exc)}
            try:
                return self._saver(ctx, self.state_path, log=self._emit)
            finally:
                try:
                    ctx.close()
                except Exception:  # noqa: BLE001
                    pass

    def _run(self):
        while not self._event.wait(self.interval):
            self.save_once()

    def start(self):
        if self._thread and self._thread.is_alive():
            return
        self._event.clear()
        self.save_once()
        self._thread = threading.Thread(target=self._run, name="login-state-saver", daemon=True)
        self._thread.start()

    def stop(self, final=True):
        self._event.set()
        thread, self._thread = self._thread, None
        if thread and thread.is_alive() and thread is not threading.current_thread():
            thread.join(timeout=5)
        if final:
            return self.save_once()
        return None


def main(argv=None):
    parser = argparse.ArgumentParser(description="中通登录态本地快照")
    parser.add_argument("--clear", action="store_true", help="删除本机登录态快照")
    parser.add_argument("--path", default=str(STATE_PATH), help="快照文件路径")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    if args.clear:
        return 0 if clear_login_state(args.path) or not Path(args.path).exists() else 1
    parser.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
