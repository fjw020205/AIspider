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


class GuardForeground(unittest.TestCase):
    def driver(self):
        driver = d.DesktopDriver()
        driver.handle, driver.pid, driver.rect = 1, (0, 2), (0, 0, 100, 100)
        driver.title, driver.host, driver.dirty_mark = '中通客服', None, False
        return driver

    def run_with(self, driver, fn, fg=999, pid=(0, 2), rect=(0, 0, 100, 100), title='中通客服'):
        patches = (
            patch.object(d.gui, 'GetForegroundWindow', return_value=fg),
            patch.object(d.win32process, 'GetWindowThreadProcessId', return_value=pid),
            patch.object(d.gui, 'GetWindowRect', return_value=rect),
            patch.object(d.gui, 'GetWindowText', return_value=title),
            patch.object(d.win32api, 'GetAsyncKeyState', return_value=0),
        )
        for item in patches:
            item.start()
        try:
            fn()
        finally:
            for item in patches:
                item.stop()

    def test_C80_1_scan_guard_allows_background(self):
        driver = self.driver()
        self.run_with(driver, lambda: driver.guard(foreground=False))

    def test_C80_2_background_guard_still_checks_title(self):
        driver = self.driver()
        with self.assertRaisesRegex(ValueError, '窗口标题改变'):
            self.run_with(driver, lambda: driver.guard(foreground=False), title='其他窗口')

    def test_C80_3_scan_runs_when_window_in_background(self):
        driver = self.driver()
        driver.controls = lambda area: []
        self.run_with(driver, lambda: self.assertEqual(driver.run({'action': 'scan', 'area': [0, 0, 1, 1]}), []))

    def test_C80_4_click_still_requires_foreground(self):
        driver = self.driver()
        with self.assertRaisesRegex(ValueError, '前台窗口改变'):
            self.run_with(driver, lambda: driver.run({'action': 'click', 'area': [0, 0, 1, 1], 'rule': {'text': 'x'}}))


if __name__ == '__main__':
    unittest.main()
