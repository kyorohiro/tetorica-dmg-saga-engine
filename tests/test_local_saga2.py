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
