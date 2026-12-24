import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'python'))
import desktop as d


class GuardTitle(unittest.TestCase):
    def guard_result(self, title, current, dirty_mark):
        driver = d.DesktopDriver()
        driver.handle, driver.pid, driver.rect = 1, (0, 2), (0, 0, 100, 100)
        driver.title, driver.host, driver.dirty_mark = title, None, dirty_mark
        with patch.object(d.gui, 'GetForegroundWindow', return_value=1), \
             patch.object(d.win32process, 'GetWindowThreadProcessId', return_value=(0, 2)), \
             patch.object(d.gui, 'GetWindowRect', return_value=(0, 0, 100, 100)), \
             patch.object(d.gui, 'GetWindowText', return_value=current), \
             patch.object(d.win32api, 'GetAsyncKeyState', return_value=0):
            driver.guard()

    def test_C61_1_notepad_dirty_mark_allowed(self):
        self.guard_result('aispider.txt - 记事本', '*aispider.txt - 记事本', True)

    def test_C61_2_other_title_change_still_stops(self):
        with self.assertRaisesRegex(ValueError, '窗口标题改变'):
            self.guard_result('aispider.txt - 记事本', '其他窗口 - 记事本', True)

    def test_C61_3_dirty_mark_not_global(self):
        with self.assertRaisesRegex(ValueError, '窗口标题改变'):
            self.guard_result('中通客服', '*中通客服', False)


if __name__ == '__main__':
    unittest.main()
