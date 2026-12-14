from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from .archives import Archives, versions
from .jobs import write


class WorkerEvidence(unittest.TestCase):
    def test_digest_required_and_validated(self):
        with TemporaryDirectory() as work:
            folder = Path(work)/"checks"/"worker-optics"
            digest = sha256(b"test bytes").hexdigest()
            with self.assertRaisesRegex(ValueError, "No local worker"):
                Archives(work, True).identity(digest)
            self.assertEqual(Archives(work).identity(digest), {"binary": digest})
            write(folder/"identity.json", dict(git="1"*40, date="2026-12-11T04:05:06Z",
                                              exe=digest.upper()))
            path = folder/"rg-native.exe"
            path.write_bytes(b"test bytes")
            archives = Archives(work, True)
            item = dict(binary=digest, commit="2"*40, modified=False, shader="3"*64)
            other = dict(item, commit="4"*40, modified=True)
            data, = versions([item, other, other], archives)
            self.assertEqual(data["hosts"], ["2"*40, "4"*40])
            self.assertEqual(data["snapshot"], "1"*40)
            self.assertEqual((data["rows"], data["changed"]), (3, 2))
            with self.assertRaisesRegex(ValueError, "different shader"):
                versions([item, dict(other, shader="a"*64)], archives)
            path.write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, "Archived worker changed"):
                Archives(work).identity(digest)
