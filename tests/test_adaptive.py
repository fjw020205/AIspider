import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'python'))
import desktop as d


class Rect:
    def __init__(self, l, t, r, b):
        self.left, self.top, self.right, self.bottom = l, t, r, b

    def width(self):
        return self.right - self.left

    def height(self):
        return self.bottom - self.top

    def mid_point(self):
        return ((self.left + self.right) / 2, (self.top + self.bottom) / 2)


def text_control(cls, bounds, runtime=(1, 2, 3)):
    box = Mock()
    box.element_info.control_type = 'Group'
    box.element_info.class_name = cls
    box.element_info.runtime_id = runtime
    box.rectangle.return_value = bounds
    ctrl = Mock()
    ctrl.parent.return_value = box
    return ctrl


class AdaptiveGeometry(unittest.TestCase):
    def test_C81_1_layout_from_real_anchors(self):
        rect = (-9, -9, 1929, 1039)
        doc = Rect(5, 100, 1915, 1025)
        edit = Rect(528, 766, 1849, 924)
        send = Rect(1762, 937, 1863, 973)
        layout = d.adaptive_geometry(rect, doc, edit, send)
        self.assertAlmostEqual(layout['column'][0], .277, places=3)
        self.assertAlmostEqual(layout['column'][1], .966, places=3)
        self.assertAlmostEqual(layout['history'][0], .277, places=3)
        self.assertAlmostEqual(layout['history'][1], .104, places=3)
        self.assertAlmostEqual(layout['history'][2], .966, places=3)
        self.assertAlmostEqual(layout['history'][3], .740, places=3)
        self.assertAlmostEqual(layout['actions'][0], .257, places=3)
        self.assertAlmostEqual(layout['actions'][1], .720, places=3)
        self.assertAlmostEqual(layout['actions'][2], .986, places=3)
        self.assertAlmostEqual(layout['actions'][3], .957, places=3)

    def test_C81_2_narrow_centered_column(self):
        rect = (0, 0, 1366, 768)
        doc = Rect(0, 70, 1366, 760)
        edit = Rect(490, 584, 850, 692)
        send = Rect(860, 660, 900, 706)
        layout = d.adaptive_geometry(rect, doc, edit, send)
        self.assertAlmostEqual(layout['column'][0], 490 / 1366, places=3)
        self.assertAlmostEqual(layout['column'][1], 900 / 1366, places=3)
        self.assertAlmostEqual(layout['history'][1], 70 / 768, places=3)
        self.assertAlmostEqual(layout['history'][3], 584 / 768, places=3)
        self.assertAlmostEqual(d.column_x(.60, layout['column']), (.60 * 1366 - 490) / 410, places=3)
        self.assertLess(d.column_x(.45, layout['column']), .48)
        self.assertGreater(d.column_x(.62, layout['column']), .69)

    def test_C81_3_missing_anchor_stops_with_layout_error(self):
        with self.assertRaisesRegex(ValueError, '页面布局或缩放不一致'):
            d.adaptive_geometry((0, 0, 1000, 800), Rect(0, 80, 1000, 780), None, Rect(850, 700, 930, 750))
        with self.assertRaisesRegex(ValueError, '页面布局或缩放不一致'):
            d.adaptive_geometry((0, 0, 1000, 800), Rect(0, 80, 1000, 780), Rect(300, 600, 900, 700), None)

    def test_C81_4_bubble_hint_and_clip_use_column_and_adaptive_area(self):
        rect = (0, 0, 1000, 800)
        area = [.3, .1, .9, .75]
        column = [.3, .9]
        agent = d.bubble(text_control('message', Rect(320, 100, 500, 150)), rect, area, column)
        self.assertEqual(agent['hint'], '客服')
        self.assertNotIn('clipped', agent)
        mine = d.bubble(text_control('message', Rect(820, 200, 900, 250)), rect, area, column)
        self.assertEqual(mine['hint'], '我方')
        middle = d.bubble(text_control('message', Rect(550, 200, 650, 250)), rect, area, column)
        self.assertEqual(middle, {})
        clipped = d.bubble(text_control('message', Rect(320, 50, 500, 150)), rect, area, column)
        self.assertEqual(clipped, {'clipped': True})

    def test_C81_5_legacy_bubble_without_column_unchanged(self):
        rect = (0, 0, 1000, 800)
        legacy = d.bubble(text_control('message', Rect(310, 200, 500, 250)), rect, [.2, .22, .97, .74])
        self.assertEqual(legacy['hint'], '客服')
        shifted = d.bubble(text_control('message', Rect(400, 200, 500, 250)), rect, [.2, .22, .97, .74])
        self.assertEqual(shifted, {})


class AdaptiveRun(unittest.TestCase):
    def driver(self):
        driver = d.DesktopDriver()
        driver.host = 'kf.zto.com'
        driver.handle, driver.pid, driver.title = 18, (0, 2), '中通客服'
        driver.dirty_mark = False
        driver.rect = (0, 0, 1000, 800)
        driver.guard = Mock()
        driver.anchors = {
            'doc': Rect(100, 80, 990, 790),
            'edit': Rect(300, 600, 900, 720),
            'send': Rect(850, 700, 930, 750),
        }
        return driver

    def test_C81_6_scan_adaptive_filters_history_and_marks_column(self):
        driver = self.driver()
        calls = []
        pairs = [
            ({'role': 'Text', 'x': .40, 'y': .30, 'text': '客服消息'}, text_control('message', Rect(320, 200, 500, 280), (1, 1))),
            ({'role': 'Text', 'x': .85, 'y': .50, 'text': '我方消息'}, text_control('message', Rect(800, 380, 900, 420), (1, 2))),
            ({'role': 'Hyperlink', 'x': .10, 'y': .30, 'text': '侧栏'}, Mock()),
            ({'role': 'Text', 'x': .40, 'y': .85, 'text': '底部'}, text_control('message', Rect(320, 660, 500, 700), (1, 3))),
        ]

        def controls(area):
            calls.append(area)
            return pairs

        driver.controls = controls
        rows = driver.run({'action': 'scan', 'area': [.2, .22, .97, .74], 'bubbles': True, 'adaptive': True})
        self.assertEqual(calls, [[0, 0, 1, 1]])
        self.assertEqual([r['text'] for r in rows], ['客服消息', '我方消息'])
        self.assertEqual([r['hint'] for r in rows], ['客服', '我方'])
        self.assertAlmostEqual(rows[0]['col'], (.40 - .30) / .63, places=3)
        self.assertAlmostEqual(rows[1]['col'], (.85 - .30) / .63, places=3)
        self.assertNotIn('clipped', rows[0])

    def test_C81_7_find_adaptive_uses_action_area(self):
        driver = self.driver()
        inside = {'role': 'Button', 'x': .89, 'y': .91, 'text': '发送'}
        outside = {'role': 'Button', 'x': .05, 'y': .91, 'text': '发送'}
        driver.controls = lambda area: [(inside, Mock()), (outside, Mock())]
        found = driver.run({'action': 'find', 'rule': {'text': '发送'}, 'adaptive': True})
        self.assertEqual(found, inside)

    def test_C81_8_scan_adaptive_without_anchors_stops(self):
        driver = self.driver()
        driver.anchors = {'doc': Rect(100, 80, 990, 790)}
        driver.controls = lambda area: []
        with self.assertRaisesRegex(ValueError, '页面布局或缩放不一致'):
            driver.run({'action': 'scan', 'area': [.2, .22, .97, .74], 'bubbles': True, 'adaptive': True})


class AdaptiveOcr(unittest.TestCase):
    driver = AdaptiveRun.driver

    def test_C82_1_layout_action_returns_adaptive_geometry(self):
        driver = self.driver()
        driver.controls = lambda area: []
        layout = driver.run({'action': 'layout'})
        self.assertAlmostEqual(layout['column'][0], .30, places=3)
        self.assertAlmostEqual(layout['column'][1], .93, places=3)
        self.assertEqual(layout['history'], [layout['column'][0], .1, layout['column'][1], .75])
        self.assertAlmostEqual(layout['actions'][0], .28, places=3)
        self.assertAlmostEqual(layout['actions'][1], .73, places=3)
        self.assertAlmostEqual(layout['actions'][2], .95, places=3)
        self.assertAlmostEqual(layout['actions'][3], .9575, places=3)

    def test_C82_2_ocr_adaptive_uses_history_area_and_marks_column(self):
        driver = self.driver()
        calls = []
        driver.controls = lambda area: (calls.append(area), [])[1]
        seen = []
        rows = [{'role': 'OCR', 'text': '客服消息', 'x': .40, 'y': .30},
                {'role': 'OCR', 'text': '我方消息', 'x': .85, 'y': .50}]
        driver.vision = Mock(side_effect=lambda area: (seen.append(area), rows)[1])
        out = driver.run({'action': 'ocr', 'area': [.2, .22, .97, .74], 'adaptive': True})
        self.assertEqual(calls, [[0, 0, 1, 1]])
        self.assertEqual(seen, [[.30, .1, .93, .75]])
        self.assertEqual([r['col'] for r in out], [round((.40 - .30) / .63, 4), round((.85 - .30) / .63, 4)])

    def test_C82_3_ocr_adaptive_dialogue_filters_in_adaptive_area(self):
        driver = self.driver()
        pairs = [({'role': 'Text', 'x': .40, 'y': .30, 'text': '客服消息'},
                  text_control('message', Rect(320, 200, 500, 280), (1, 1)))]
        areas = []
        driver.controls = lambda area: (areas.append(area), pairs)[1]
        rows = [{'role': 'OCR', 'text': '客服消息', 'x': .40, 'y': .30},
                {'role': 'OCR', 'text': '侧栏', 'x': .05, 'y': .30}]
        driver.vision = Mock(return_value=rows)
        out = driver.run({'action': 'ocr', 'area': [.2, .22, .97, .74], 'adaptive': True,
                          'excludeSuggestions': True, 'dialogueOnly': True})
        self.assertEqual(areas, [[0, 0, 1, 1], [.30, .1, .93, .75]])
        self.assertEqual([r['text'] for r in out], ['客服消息'])
        self.assertEqual(out[0]['col'], round((.40 - .30) / .63, 4))

    def test_C82_4_ocr_adaptive_without_anchors_stops(self):
        driver = self.driver()
        driver.anchors = {'doc': Rect(100, 80, 990, 790)}
        driver.controls = lambda area: []
        driver.vision = Mock()
        with self.assertRaisesRegex(ValueError, '页面布局或缩放不一致'):
            driver.run({'action': 'ocr', 'area': [.2, .22, .97, .74], 'adaptive': True})
        driver.vision.assert_not_called()


class AdaptiveOcrFilter(unittest.TestCase):
    driver = AdaptiveRun.driver

    class Root:
        def __init__(self, groups):
            self.groups = groups

        def descendants(self, control_type=None):
            return self.groups

    def group(self, cls, bounds):
        g = Mock()
        g.element_info.class_name = cls
        g.is_visible.return_value = True
        g.rectangle.return_value = bounds
        return g

    def test_C83_1_dialogue_uses_message_group_boxes_without_text(self):
        driver = self.driver()
        driver.controls = lambda area: []
        driver.root = self.Root([self.group('message', Rect(320, 200, 500, 280))])
        rows = [{'role': 'OCR', 'text': '欢迎', 'x': .40, 'y': .30},
                {'role': 'OCR', 'text': '设置及其他', 'x': .90, 'y': .12},
                {'role': 'OCR', 'text': '侧栏', 'x': .05, 'y': .30}]
        driver.vision = Mock(return_value=rows)
        out = driver.run({'action': 'ocr', 'area': [.2, .22, .97, .74], 'adaptive': True,
                          'excludeSuggestions': True, 'dialogueOnly': True})
        self.assertEqual([r['text'] for r in out], ['欢迎'])
        self.assertEqual(out[0]['col'], round((.40 - .30) / .63, 4))

    def test_C83_2_dialogue_without_regions_falls_back_when_adaptive(self):
        driver = self.driver()
        driver.controls = lambda area: []
        driver.root = self.Root([])
        rows = [{'role': 'OCR', 'text': '客服消息', 'x': .40, 'y': .30},
                {'role': 'OCR', 'text': '另一行', 'x': .70, 'y': .40}]
        driver.vision = Mock(return_value=[dict(r) for r in rows])
        req = {'action': 'ocr', 'area': [.2, .22, .97, .74],
               'excludeSuggestions': True, 'dialogueOnly': True}
        out = driver.run({**req, 'adaptive': True})
        self.assertEqual([r['text'] for r in out], ['客服消息', '另一行'])
        self.assertEqual(driver.run(req), [])

    def test_C83_3_dialogue_excludes_menu_and_chrome_keeps_message(self):
        driver = self.driver()
        menu_box = Mock()
        menu_box.element_info.class_name = 'message question-btn'
        menu_box.rectangle.return_value = Rect(320, 460, 500, 520)
        menu_ctrl = Mock()
        menu_ctrl.parent.return_value = menu_box
        pairs = [
            ({'role': 'Text', 'x': .40, 'y': .60, 'text': '热点', 'suggestion': True}, menu_ctrl),
            ({'role': 'Text', 'x': .40, 'y': .30, 'text': '欢迎'},
             text_control('message', Rect(320, 200, 500, 280), (1, 1))),
        ]
        areas = []
        driver.controls = lambda area: (areas.append(area), pairs)[1]
        driver.root = self.Root([])
        rows = [{'role': 'OCR', 'text': '欢迎', 'x': .40, 'y': .30},
                {'role': 'OCR', 'text': '热点', 'x': .40, 'y': .60},
                {'role': 'OCR', 'text': '设置及其他', 'x': .90, 'y': .12}]
        driver.vision = Mock(return_value=rows)
        out = driver.run({'action': 'ocr', 'area': [.2, .22, .97, .74], 'adaptive': True,
                          'excludeSuggestions': True, 'dialogueOnly': True})
        self.assertEqual(areas, [[0, 0, 1, 1], [.30, .1, .93, .75]])
        self.assertEqual([r['text'] for r in out], ['欢迎'])
        self.assertEqual(out[0]['col'], round((.40 - .30) / .63, 4))


class AdaptiveOcrGeometry(unittest.TestCase):
    driver = AdaptiveRun.driver

    def test_C97_1_recognize_returns_box(self):
        class FakeImage:
            shape = (100, 100, 3)
        fake = Mock(return_value=([
            ([[10, 20], [50, 20], [50, 40], [10, 40]], '客服消息', .99),
            ([[0, 0], [10, 0], [10, 10], [0, 10]], '低分', .5),
        ], None))
        with patch.object(d, 'model', return_value=fake):
            rows = d.recognize(FakeImage())
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['text'], '客服消息')
        self.assertEqual(rows[0]['box'], [.1, .2, .5, .4])
        self.assertAlmostEqual(rows[0]['x'], .3, places=3)
        self.assertAlmostEqual(rows[0]['y'], .3, places=3)

    def test_C97_2_vision_maps_box_into_window_coordinates(self):
        driver = self.driver()
        driver.capture = Mock(return_value=b'x')
        driver.guard = Mock()
        with patch.object(d, 'recognize', return_value=[{'role': 'OCR', 'text': '消息', 'x': .5, 'y': .5, 'box': [0, .2, 1, .4]}]):
            rows = driver.vision([.2, .2, .8, .8])
        for actual, expected in zip(rows[0]['box'], [.2, .32, .8, .44]):
            self.assertAlmostEqual(actual, expected, places=3)
        self.assertAlmostEqual(rows[0]['x'], .5, places=3)
        self.assertAlmostEqual(rows[0]['y'], .5, places=3)

    def test_C97_3_adaptive_ocr_marks_hint_and_edge_clipped(self):
        driver = self.driver()
        driver.controls = lambda area: []
        area = [.30, .1, .93, .75]
        rows = [
            {'role': 'OCR', 'text': '客服消息', 'x': .40, 'y': .30, 'box': [.32, .30, .50, .35]},
            {'role': 'OCR', 'text': '我方消息', 'x': .85, 'y': .50, 'box': [.60, .50, .9295, .55]},
            {'role': 'OCR', 'text': '居中提示', 'x': .615, 'y': .60, 'box': [.45, .60, .75, .65]},
        ]
        driver.vision = Mock(return_value=[dict(r) for r in rows])
        out = driver.run({'action': 'ocr', 'area': [.2, .22, .97, .74], 'adaptive': True})
        self.assertEqual([r.get('hint') for r in out], ['客服', '我方', None])
        self.assertAlmostEqual(out[0]['col'], round((.40 - .30) / .63, 4), places=4)
        self.assertNotIn('clipped', out[0])
        self.assertEqual(out[1].get('clipped'), True)
        self.assertNotIn('clipped', out[2])
        self.assertEqual(area, [.30, .1, .93, .75])

    def test_C97_4_non_adaptive_ocr_keeps_no_geometry(self):
        driver = self.driver()
        driver.controls = lambda area: []
        rows = [{'role': 'OCR', 'text': '客服消息', 'x': .40, 'y': .30}]
        driver.vision = Mock(return_value=[dict(r) for r in rows])
        out = driver.run({'action': 'ocr', 'area': [.2, .22, .97, .74]})
        self.assertEqual(out, rows)


if __name__ == '__main__':
    unittest.main()
