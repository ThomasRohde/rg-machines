import unittest

from .packing import CODECS, FRAMES, check_repeat, compression_tag, summarize


class PackingTest(unittest.TestCase):
    def setUp(self):
        self.hashes = {f: f"{f:064x}" for f in FRAMES}
        self.rows = []
        self.data = dict(schema="rg-packing/1", width=3840, height=2160, threads=6, runs=self.rows)
        for i in range(60):
            section, index = divmod(i, 5)
            shot, lap = divmod(section, 3)
            frame, code = FRAMES[shot], (section+index) % 5
            self.rows.append(dict(frame=frame, source=self.hashes[frame], order=index+1, round=lap+1,
                                  codec=CODECS[code], exrSha256=f"{code:064x}", pngSha256=f"{shot:064x}",
                                  exrBytes=200+code, pngBytes=300+shot,
                                  seconds=dict(exr=1, outputWall=1.1, color=.7, png=.3)))

    def test_controls_share_images_but_have_independent_clocks(self):
        second = [{**r, "seconds": {"exr": .4}} for r in self.rows]
        check_repeat(self.rows, second)
        second[-1]["exrSha256"] = "9"*64
        with self.assertRaises(ValueError):
            check_repeat(self.rows, second)

    def test_native_compression_tag(self):
        marker = b"compression\0compression\0\x01\x00\x00\x00"
        self.assertEqual(compression_tag(b"channels"+marker+b"\x04lineOrder"), 4)
        for header in (b"", marker, marker+marker+b"\x03"):
            with self.assertRaises(ValueError):
                compression_tag(header)

    def test_summary(self):
        results = list(summarize(self.data, self.hashes))
        self.assertEqual(len(results), 5)
        self.assertEqual(results[2]["name"], "PIZ")
        self.assertEqual(results[2]["pairs"], 12)
        self.assertEqual(results[2]["exrBytes"], 202)
        self.assertEqual(results[3]["pngBytes"], 301.5)

    def test_timing_source_order_and_repeatability(self):
        for key, value in (("source", "0"*64), ("codec", "PIZ"), ("order", 5),
                           ("exrSha256", "9"*64), ("pngBytes", 340), ("exrBytes", 4),
                           ("seconds", dict(exr=.1, color=.1, png=.1, outputWall=.1))):
            with self.subTest(key=key):
                row = self.rows[0]
                self.rows[0] = {**row, key: value}
                with self.assertRaises(ValueError):
                    list(summarize(self.data, self.hashes))
                self.rows[0] = row
