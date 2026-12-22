import ctypes
import logging
import os
from pathlib import Path
import subprocess
import time

import win32com.client
import win32con
import win32event
import win32gui as gui
import win32process
import win32ts

import login_state

ROOT = Path(os.environ['LOCALAPPDATA']) / 'AIspider' / 'zhongtong' / 'browser'
HOME = 'https://www.zto.com/'
logger = logging.getLogger(__name__)


def installed():
    return [exe for relative in (r'Microsoft\Edge\Application\msedge.exe', r'Google\Chrome\Application\chrome.exe')
            for key in ('ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA') if key in os.environ
            if (exe := Path(os.environ[key]) / relative).is_file()]


def executable():
    choices = installed()
    existing = [name for name in ('msedge', 'chrome') if (ROOT / name).is_dir()]
    if len(existing) > 1:
        raise ValueError('检测到多个专用配置，请先确认浏览器')
    if existing:
        choices = [exe for exe in choices if exe.stem == existing[0]]
    if not choices:
        raise ValueError('未找到对应的 Edge 或 Chrome，请检查专用浏览器安装和配置')
    return choices[0]


def profile_dir():
    return ROOT / executable().stem


def arguments(command):
    parse = ctypes.windll.shell32.CommandLineToArgvW
    parse.restype = ctypes.POINTER(ctypes.c_wchar_p)
    count = ctypes.c_int()
    argv = parse(command, ctypes.byref(count))
    if not argv:
        raise ValueError('无法核验浏览器参数，已停止')
    try:
        return argv[1:count.value]
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.cast(argv, ctypes.c_void_p))


def browser_pids(strict=True):
    exe = executable()
    session = win32ts.ProcessIdToSessionId(os.getpid())
    rows = win32com.client.GetObject('winmgmts:').ExecQuery(
        f"SELECT ProcessId, ExecutablePath, CommandLine FROM Win32_Process WHERE SessionId={session} AND Name='{exe.name}'")
    result = set()
    unknown = False
    for row in rows:
        command, path = row.CommandLine, row.ExecutablePath
        if path and Path(path) != exe:
            continue
        if command:
            args = arguments(command)
            if any(arg.startswith('--type=') for arg in args):
                continue
            profiles = [Path(arg.split('=', 1)[1]) for arg in args if arg.startswith('--user-data-dir=')]
            if profiles != [ROOT / exe.stem]:
                continue
        if not command or not path:
            unknown = True
            if strict:
                logging.getLogger(__name__).warning('身份未知 PID=%s 缺少%s%s', row.ProcessId,
                                                    ' CommandLine' if not command else '',
                                                    ' ExecutablePath' if not path else '')
            continue
        result.add(row.ProcessId)
    if strict and unknown and not result:
        raise ValueError('无法读取浏览器进程身份，请检查权限，未新开页面')
    return result


def create_browser(args):
    process = win32com.client.GetObject('winmgmts:').Get('Win32_Process')
    params = process.Methods_('Create').InParameters.SpawnInstance_()
    params.CommandLine = subprocess.list2cmdline(args)
    result = process.ExecMethod_('Create', params)
    if result.ReturnValue != 0 or not result.ProcessId:
        raise ValueError(f'专用浏览器启动失败，WMI 返回码 {result.ReturnValue}，未重试')
    return result.ProcessId


def maximize_browser(pid, timeout=5):
    deadline = time.monotonic() + timeout
    while True:
        matched = []

        def collect(hwnd, _):
            if (gui.IsWindowVisible(hwnd) and win32process.GetWindowThreadProcessId(hwnd)[1] == pid
                    and gui.GetWindowText(hwnd)):
                matched.append(hwnd)

        gui.EnumWindows(collect, None)
        if matched:
            hwnd = matched[0]
            if gui.GetWindowPlacement(hwnd)[1] == win32con.SW_SHOWMAXIMIZED:
                return True
            gui.ShowWindow(hwnd, win32con.SW_MAXIMIZE)
            logger.info('已最大化专用浏览器窗口')
            return True
        if time.monotonic() >= deadline:
            logger.warning('未找到专用浏览器窗口，跳过最大化')
            return False
        time.sleep(.1)


def launch():
    lock = win32event.CreateMutex(None, False, r'Local\AIspider.Zhongtong.Start')
    if win32event.WaitForSingleObject(lock, 0) == win32event.WAIT_TIMEOUT:
        raise ValueError('专用浏览器正在启动，请稍后继续')
    try:
        exe = executable()
        if browser_pids():
            raise ValueError('专用浏览器已运行，未确认中通页面，请切回原页后继续')
        profile = ROOT / exe.stem
        profile.mkdir(parents=True, exist_ok=True)
        try:
            (profile / 'DevToolsActivePort').unlink()
        except OSError:
            pass
        pid = create_browser([str(exe), f'--user-data-dir={profile}', '--no-first-run',
                              '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'])
        deadline = time.monotonic() + 8
        while pid not in browser_pids(strict=False):
            if time.monotonic() >= deadline:
                raise ValueError('未确认专用浏览器启动，请检查窗口，不重复启动')
            time.sleep(.1)
        maximize_browser(pid)
        open_target(exe, profile)
    finally:
        win32event.ReleaseMutex(lock)


def open_target(exe, profile, url=HOME + 'myExpress', timeout=8):
    """先恢复本地登录态与页面存储，再导航到目标页；恢复失败仍打开页面并留下日志。"""
    ctx = None
    try:
        ctx = login_state.connect_context(profile, timeout)
        login_state.load_login_state(ctx, login_state.STATE_PATH, log=logger.info)
        ctx.navigate(url)
    except Exception as exc:  # noqa: BLE001
        logger.warning('登录态恢复失败：%s', exc)
        try:
            create_browser([str(exe), f'--user-data-dir={profile}', url])
        except Exception as fallback_exc:  # noqa: BLE001
            logger.warning('打开目标页面失败：%s', fallback_exc)
            raise ValueError('专用浏览器已启动，但未能恢复登录态或打开页面，请检查窗口') from fallback_exc
        return {'ok': False, 'error': str(exc)}
    finally:
        if ctx is not None:
            ctx.close()
    return {'ok': True}
