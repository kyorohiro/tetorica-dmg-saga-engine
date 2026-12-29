"""Optional static cross-checks for the local Japanese Rev 0 cartridge."""
from pathlib import Path
import unittest

from tools.inspect_rom import inspect

ROM = Path(__file__).resolve().parents[1] / 'w/roms/SaGa2.gb'


@unittest.skipUnless(ROM.is_file(), 'local SaGa2.gb not installed')
class EventLinks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = ROM.read_bytes()
        if not inspect(cls.data)['baseline']:
            raise ValueError('Expected the documented Japanese Rev 0 baseline')

    def check_links(self, opcode, links):
        for pc, target in links.items():
            with self.subTest(pc=hex(pc)):
                self.assertEqual(self.data[pc], opcode)
                self.assertEqual(int.from_bytes(self.data[pc+1:pc+3], 'little'), target)

    def test_placement(self):
        self.check_links(0xcd, {0x3368: 0x3397, 0x33a6: 0x018c, 0x33ba: 0x0192})
        self.check_links(0xc3, {0x018c: 0x0615, 0x0192: 0x063e, 0x343a: 0x339a})

    def test_interaction(self):
        self.check_links(0xcd, {0x1a5d: 0x3039, 0x1a6c: 0x391d,
                                0x3062: 0x29b3, 0x3074: 0x3183})
        self.check_links(0xea, {0x30d2: 0xc442, 0x30d6: 0xc443})
        self.check_links(0xfa, {0x391d: 0xc43d, 0x3924: 0xc443, 0x3928: 0xc442})

    def test_script_entry(self):
        self.assertEqual(self.data[0x3a76], 0xe7)  # RST $20
        self.check_links(0xc3, {0x20: 0x0819, 0x30: 0x0701})
        self.check_links(0xcd, {0x088d: 0x07e0, 0x0895: 0x070c})
        self.assertEqual(self.data[0x0710], 0xf7)  # RST $30

    def test_map_inventory(self):
        from tools.map_inventory import inventory
        self.check_links(0xcd, {0x1b00: 0x1caf, 0x1b1e: 0x338a, 0x3394: 0x363f})
        self.check_links(0xea, {0x1c69: 0xc44b, 0x1c70: 0xc44c,
                                0x1d05: 0xc459, 0x1d09: 0xc45a})
        self.assertEqual(inventory(self.data), dict(
            destinations=511, headers=212, shared_headers=162,
            enabled_headers=170, rows_per_header_total=642, max_rows=18))

    def test_long_candidate_list(self):
        from tools.map_inventory import BANK, placement
        bank = self.data[7*BANK:8*BANK]
        start, count = placement(bank, 0x56cb)
        self.assertEqual((start, count), (0x56e4, 18))
        for value in range(16):
            passed = []
            for row in range(count):
                pos = start - 0x4000 + row * 6
                selector, bounds = bank[pos:pos+2]
                self.assertNotEqual(selector, 0x80)
                if bounds != 0x0f:
                    self.assertEqual(selector & 31, 0x18)
                if bounds >> 4 <= value <= bounds & 15:
                    passed.append(row + 1)
            self.assertEqual(len(passed), 16 if value < 14 else 18)
            self.assertEqual(passed[15], 18 if value < 14 else 16)
