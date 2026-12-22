import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'python'))
import motion


class MotionTests(unittest.TestCase):
    def test_curve(self):
        points = list(motion.path((0, 0), (800, 0)))
        self.assertEqual(points[-1], (800, 0))
        self.assertTrue(any(y for x, y in points))
        steps = [b[0]-a[0] for a, b in zip(points, points[1:])]
        self.assertGreater(steps[len(steps)//2], max(steps[0], steps[-1]))
        self.assertEqual(list(motion.path((1, 1), (1, 1))), [])
        self.assertEqual(list(motion.path((0, 0), (-1, 0)))[-1], (-1, 0))

    def test_takeover(self):
        with patch.object(motion, 'position', side_effect=[(0, 0), (50, 50)]), patch.object(motion, 'move_cursor') as move:
            with self.assertRaisesRegex(ValueError, '接管'):
                motion.glide((300, 0))
            move.assert_not_called()

    def test_escape(self):
        with patch.object(motion, 'position', return_value=(0, 0)), patch.object(motion, 'pressed', return_value=-32768), patch.object(motion, 'move_cursor') as move:
            with self.assertRaisesRegex(ValueError, '中断'):
                motion.glide((300, 0))
            move.assert_not_called()


if __name__ == '__main__':
    unittest.main()
