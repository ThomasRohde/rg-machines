"""A raw diagnostic can be read in place or from the lossless archive."""
from pathlib import Path
import tempfile
import unittest

from . import guide_pack as storage
from .guide_check import read_buffer
from .jobs import write, read


class GuideStorageTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.row = dict(prefix="14-full-normal-8", rows=96, frame=14)
        self.names = [f"{self.row['prefix']}-{k}.f32" for k in storage.CHANNELS]
        write(self.root/"guides.json",
              dict(schema="rg-filter-input/1", batches=[self.row], width=1920))
        for i, name in enumerate(self.names):
            (self.root/name).write_bytes(bytes([i % 2])*storage.SIZE)
        self.index = self.root/storage.STORE/"index.json"

    def test_roundtrip(self):
        def read_field():
            return read_buffer(self.root, 1920, self.row, "normal").tobytes()
        expected = read_field()
        unrelated = self.root/"job.f32"
        unrelated.write_bytes(b"motion")
        self.assertEqual(storage.process(self.root, "pack"), (5, 2))
        self.assertFalse(any((self.root/n).exists() for n in self.names))
        self.assertEqual(read_field(), expected)
        storage.process(self.root, "verify")
        storage.process(self.root, "pack")
        storage.process(self.root, "restore")
        self.assertEqual((self.root/self.names[1]).read_bytes(), expected)
        self.assertNotEqual((self.root/self.names[1]).stat().st_ino,
                            (self.root/self.names[3]).stat().st_ino)
        self.assertEqual(unrelated.read_bytes(), b"motion")
        (self.root/self.names[1]).write_bytes(b"?" * storage.SIZE)
        with self.assertRaises(ValueError):
            storage.process(self.root, "pack")
        self.assertTrue((self.root/self.names[1]).exists())

    def test_bad_field_stops_before_removal(self):
        (self.root/self.names[-1]).write_bytes(b"short")
        with self.assertRaises(ValueError):
            storage.process(self.root, "pack")
        self.assertTrue(all((self.root/n).exists() for n in self.names))
        self.assertFalse(self.index.exists())

    def test_check_archive_and_index(self):
        storage.process(self.root, "pack")
        doc = read(self.index)
        key = doc["files"][self.names[0]]
        blob = self.index.parent/(key+".rgb")
        value = blob.read_bytes()
        blob.write_bytes(b"!" * len(value))
        with self.assertRaises(ValueError):
            storage.read_packed(self.root, self.names[0])
        blob.write_bytes(value)
        doc["files"][self.names[0]] = "../other"
        write(self.index, doc)
        with self.assertRaises(ValueError):
            storage.process(self.root, "restore")
        doc["files"][self.names[0]] = key
        write(self.index, doc)
        write(self.root/"guides.json", {})
        with self.assertRaises(ValueError):
            storage.read_packed(self.root, self.names[0])

    def test_inventory_rejects_escape_and_duplicates(self):
        for batches in [[dict(self.row, prefix="../bad")], [self.row, self.row]]:
            write(self.root/"guides.json", dict(schema="rg-filter-input/1", batches=batches, width=1920))
            with self.assertRaises(ValueError):
                storage.inventory(self.root)
