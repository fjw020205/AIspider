from math import hypot
from time import monotonic, sleep
from win32api import GetAsyncKeyState as pressed, GetCursorPos as position, SetCursorPos as move_cursor


def path(start, end):
    x, y = start
    dx, dy = end[0] - x, end[1] - y
    distance = hypot(dx, dy)
    if not distance:
        return
    frames = min(48, max(1, round(1.4 * distance ** .5)))
    bend = min(.06, 42 / distance)
    for frame in range(1, frames + 1):
        t = frame / frames
        u = t * t * (3 - 2 * t)
        arc = 4 * bend * u * (1 - u)
        yield round(x + dx*u - dy*arc), round(y + dy*u + dx*arc)


def check_cursor(expected):
    if position() != expected:
        raise ValueError('鼠标已被接管或移动受限，停止操作')
    if any(pressed(key) & 0x8000 for key in (27, 1, 2, 4)):
        raise ValueError('按键中断，停止移动')


def glide(end):
    expected = position()
    start = monotonic()
    for frame, point in enumerate(path(expected, end), 1):
        sleep(max(0, start + frame / 60 - monotonic()))
        check_cursor(expected)
        move_cursor(point)
        expected = point
