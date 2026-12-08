"""Regression checks for source priority and inherited LTX costs."""
import unittest
from import_item_prices import resolve_price


def sections(cost):
    return {'sample': {'parents': ['parent'], 'fields': {}},
            'parent': {'parents': [], 'fields': {'cost': str(cost)}}}


class PricePrecedenceTests(unittest.TestCase):
    def test_overhaul_then_junk_then_base_and_zero(self):
        base, junk, overhaul = sections(100), sections(200), sections(300)
        self.assertEqual(resolve_price('sample', 'sample', 'sample', base, junk, overhaul), (300, 'overhaul'))
        self.assertEqual(resolve_price('sample', 'sample', 'sample', base, junk, {}), (200, 'junk'))
        self.assertEqual(resolve_price('sample', 'sample', None, base, junk, {}), (100, 'base'))
        self.assertEqual(resolve_price('sample', 'sample', 'sample', base, junk, sections(0)), (0, 'overhaul'))
        self.assertEqual(resolve_price('unknown', None, None, base, junk, overhaul), (None, None))


if __name__ == '__main__':
    unittest.main()
