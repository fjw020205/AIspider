import sys
import win32api
import win32gui
import win32process


handle, owner = map(int, sys.argv[1:])
if win32process.GetWindowThreadProcessId(handle)[1] != owner:
    sys.exit(1)

front = win32gui.GetForegroundWindow()
if front and front != handle:
    current = win32api.GetCurrentThreadId()
    active = win32process.GetWindowThreadProcessId(front)[0]
    win32gui.PeekMessage(0, 0, 0, 0)
    win32process.AttachThreadInput(current, active, True)
    try:
        win32gui.SetForegroundWindow(handle)
    finally:
        win32process.AttachThreadInput(current, active, False)
else:
    win32gui.SetForegroundWindow(handle)
