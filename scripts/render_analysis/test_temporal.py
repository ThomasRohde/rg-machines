"""Filter controls. The input is the native RGB field alone."""
import unittest
import numpy as np
from .temporal_filter import filtered, neighbors
from .rigid import BOUND, history_mask, axis, eligible, remap, Guides, VISIBLE, SPECULAR, FAST


class TemporalTests(unittest.TestCase):
    def setUp(self):
        yy, xx = np.indices((180, 320), np.float32)
        self.image = np.repeat((0.31 + 0.06*np.sin(0.18*xx+yy*0.2))[:, :, None], 3, 2)

    def test_seek_order_does_not_change_the_halo(self):
        keys = {37: 0, 38: 0, 39: 1.606, 40: 1.606, 41: 1.606, 43: 1.606}
        reverse = dict(reversed(list(keys.items())))
        self.assertEqual(neighbors(keys, 38), (37,))
        self.assertEqual(neighbors(keys, 39), (40,))
        self.assertEqual(neighbors(reverse, 40), (39, 41))
        self.assertEqual(neighbors(reverse, 43), ())
        x, coverage = filtered(self.image, [])
        self.assertTrue(np.array_equal(x, self.image))
        self.assertEqual(coverage, 0)

    def test_reject_bright_reflections_and_disocclusions(self):
        centre = self.image.copy()
        centre[40:100, 110:121] = 0.97
        prior = self.image.copy()
        prior[40:100, 115:126] = 0.99
        prior[120:140, 50:90] = 0.04
        x, _ = filtered(centre, [prior])
        for ys, xs in [(slice(40, 100), slice(110, 121)), (slice(121, 139), slice(51, 89))]:
            self.assertLess(float(np.max(np.abs(x[ys, xs]-centre[ys, xs]))), 1/65535)

    def test_reduce_small_pulses_and_preserve_constant_signal(self):
        x, fraction = filtered(self.image+0.006, [self.image-0.001, self.image-0.001])
        self.assertGreater(fraction, 0.8)
        self.assertLess(float(np.mean(abs(x-self.image))), 0.004)
        static, _ = filtered(self.image, [self.image, self.image])
        self.assertLess(float(np.max(abs(static-self.image))), 1/65535)

    def test_geometric_visibility_and_flow_consistency(self):
        shape = self.image.shape[:2]
        flags = np.ones(shape,np.uint32)*VISIBLE
        flags[40:80,40:80] |= SPECULAR
        flags[100:120,50:70] |= FAST
        valid = np.ones(shape,bool)
        valid[99,104] = False
        err = np.zeros(shape,np.float32)
        err[99,200] = .36
        keep = eligible(flags,valid,err)
        self.assertEqual(int(keep[25,55]),1)
        for y,x in [(50,70),(101,65),(99,106),(98,201),(79,81)]:
            self.assertEqual(int(keep[y,x]),0)

    def test_rigid_filtered_edges_and_disocclusion(self):
        a = self.image.copy()
        b = np.roll(a+.005,5,axis=1)
        offset = np.array([5,0],np.float32)
        xy = axis(*a.shape[:2])+offset
        keep = np.ones(a.shape[:2], np.uint8)
        keep[:,150:] = 0
        b[50:100,100:125] = .1
        warped, coverage = filtered(a,[b],lambda _i,img: (remap(img,xy),keep))
        self.assertAlmostEqual(coverage,.45,delta=.03)
        self.assertLess(float(np.max(abs(warped[:,150:]-a[:,150:]))),1/65535)
        self.assertLess(float(np.max(abs(warped[56:90,99:114]-a[56:90,99:114]))),1/65535)
        self.assertGreater(float(np.mean(warped[:,50:85]-a[:,50:85])),.001)

    def test_motion_guide_rejects_crosscut_pairs(self):
        from tempfile import TemporaryDirectory
        from pathlib import Path
        from .jobs import write
        with TemporaryDirectory() as root:
            doc = dict(schema="rg-motion/1",height=180,width=320,
                       profile=dict(frames=[[0,0],[1,.041]],pairs=[[0,1],[1,0]]))
            write(Path(root)/"guides.json",doc)
            with self.assertRaisesRegex(ValueError,"cross-shot"):
                Guides(root)

    def test_uniform_motion_and_mixed_footprints(self):
        shape = self.image.shape[:2]
        flags = np.ones(shape,np.uint32)*(FAST|VISIBLE)
        flags[40:80,40:80] |= BOUND
        flags[100:120,50:70] |= SPECULAR
        valid = np.ones(shape,bool)
        err = np.zeros(shape,np.float32)
        move = np.full((*shape,2), [72.,1.],np.float32)
        move[:,200:] = [30.,55.]
        self.assertFalse(eligible(flags,valid,err).any())
        safe = history_mask(flags,valid,err,move)
        self.assertEqual(int(safe[50,50]),0)
        self.assertEqual(int(safe[110,60]),0)
        self.assertEqual(int(safe[100,200]),0)
        self.assertEqual(int(safe[100,205]),1)
        self.assertGreater(float(np.mean(safe)),.90)
