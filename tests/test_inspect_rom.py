import unittest
from tools.inspect_rom import BANK, dispatch_candidates, inspect


class InventoryTest(unittest.TestCase):
    def setUp(self):
        self.data = bytearray(BANK * 2)
        self.data[0x14d] = 231
        self.data[0x14f] = 231

    def test_other_revision_or_game_has_no_profile(self):
        result = inspect(self.data)
        self.assertEqual(result['banks'], 2)
        self.assertFalse(result['baseline'])
        self.assertNotIn('dispatch_candidates', result)

    def test_corruption(self):
        for pos, reason in [(0x134, 'Header'), (BANK, 'Global'), (0x148, 'size')]:
            with self.subTest(pos=pos), self.assertRaisesRegex(ValueError, reason):
                changed = self.data.copy()
                changed[pos] = 1
                inspect(changed)
        with self.assertRaisesRegex(ValueError, 'banks'):
            inspect(self.data[:-1])

    def test_unaligned_table_and_bank_boundary(self):
        entries = list(range(256, 334))
        entries[14], entries[43] = entries[0], entries[35]
        table = b''.join(x.to_bytes(2, 'little') for x in entries)
        for start, expected in [(513, ['0201']), (BANK-156, ['3F64']), (BANK-155, [])]:
            data = bytearray([255]) * (BANK * 2)
            data[start:start+156] = table
            self.assertEqual([c['address'] for c in dispatch_candidates(data)], expected)
