import unittest

from tools.map_inventory import BANK, destinations, placement


class MapLayout(unittest.TestCase):
    def setUp(self):
        self.bank = bytearray(BANK)

    def test_saved_position_excluded(self):
        refs = list(destinations(self.bank))
        self.assertEqual(len(refs), 511)
        self.assertEqual(refs[255][:2], (5, 255))
        self.assertEqual(refs[256][:2], (6, 0))
        self.assertEqual(refs[-1][:2], (6, 254))

    def test_optional_pair_and_entries(self):
        self.bank[3] = 0xc0
        self.bank[6] = 2
        self.bank[11] = 0xff
        self.bank[13] = 0xff  # inside the first row
        self.bank[18] = 0xff
        self.assertEqual(placement(self.bank, 0x4000), (0x400c, 1))

    def test_six_images_and_more_candidates_than_slots(self):
        self.bank[3] = 0x80
        self.bank[11 + 18*6] = 0xff
        self.assertEqual(placement(self.bank, 0x4000), (0x400b, 18))

    def test_disabled(self):
        self.assertIsNone(placement(self.bank, 0x4000))

    def test_no_terminator_or_bad_address(self):
        self.bank[3] = 0x80
        for address in (0x3fff, 0x4000, 0x7fff):
            with self.assertRaises(ValueError):
                placement(self.bank, address)
