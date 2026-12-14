import base64
import json
from pathlib import Path
import tempfile
import unittest

from .template import pack


class ReportPacking(unittest.TestCase):
    def test_exact_payload_and_no_script_injection(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            video = path/"media.mp4"
            data = (bytes(range(256)) * 12289) + b"ab"
            video.write_bytes(data)
            doc = dict(films=[dict(id="r1", title="Blå </script>&<> ← 🎞", master="abc" * 100000)])
            target = path/"index.html"
            pack(doc, {"r1": video}, target)
            html = target.read_text(encoding="utf-8")
            value = html.split('<script id="data" type="application/json">')[1].split('</script>')[0]
            self.assertTrue(value.isascii())
            self.assertFalse(any(c in value for c in "<>&"))
            self.assertEqual(json.loads(value), doc)
            encoded = html.split('id="reel-r1">')[1].split('</script>')[0]
            self.assertEqual(base64.b64decode(encoded, validate=True), data)

    def test_corrupt_pack_preserves_previous_report(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            target = path/"index.html"
            target.write_bytes(b"checked copy")
            clip = path/"dummy.mp4"
            clip.write_bytes(b"small payload")
            for films in [[dict(id="bad id")], [dict(id="r1"), dict(id="r1")],
                          [dict(id="r1", error=float("nan"))]]:
                with self.assertRaises(ValueError):
                    pack(dict(films=films), {"r1": clip}, target)
                self.assertEqual(target.read_bytes(), b"checked copy")
                self.assertFalse(list(path.glob("*.tmp")))


if __name__ == "__main__":
    unittest.main()
