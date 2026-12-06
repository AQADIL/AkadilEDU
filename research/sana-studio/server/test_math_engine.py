import unittest

from math_engine import calculate, expression


class MathEngineTests(unittest.TestCase):
    def test_exact_arithmetic_and_algebra(self):
        cases = [
            ("evaluate", "3/4+2/3", "17/12"),
            ("evaluate", "sqrt(5**2+12**2)", "13"),
            ("evaluate", "(1000-800)/800*100", "25"),
            ("evaluate", "72*1000/3600*10", "200"),
            ("solve", "7*x-35", "{5}"),
            ("solve", "x**2-5*x+6", "{2, 3}"),
            ("solve", "x**2+1", "EmptySet"),
            ("differentiate", "x**3-4*x", "3*x**2 - 4"),
            ("integrate", "2*x", "x**2"),
        ]
        for operation, formula, expected in cases:
            with self.subTest(formula=formula):
                self.assertEqual(calculate({"operation": operation, "expression": formula})["exact"], expected)

    def test_rejects_code_execution_and_excessive_expressions(self):
        for text in ['__import__("os").system("echo unsafe")', 'x.__class__', '[x for x in []]', '2**1000000', '1/0', 'open("secret")', 'lambda: 1', 'sqrt(x, 2)']:
            with self.subTest(text=text), self.assertRaises((ValueError, SyntaxError)):
                expression(text, 'x')

    def test_missing_values_and_unsupported_operations_fail(self):
        for payload in [
            {"operation": "evaluate", "expression": "x+1"},
            {"operation": "solve", "expression": "sin(x)"},
            {"operation": "run", "expression": "1"},
        ]:
            with self.assertRaises(ValueError):
                calculate(payload)


if __name__ == '__main__':
    unittest.main()
