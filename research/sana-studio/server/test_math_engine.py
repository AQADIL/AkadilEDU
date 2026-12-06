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

    def test_fraction_steps_preserve_the_original_expression(self):
        from fractions import Fraction
        for a, b, c, d in [(3, 4, 2, 3), (1, 6, 1, 3), (-2, 3, 5, 7), (5, 12, 7, 18)]:
            for sign in ["+", "-"]:
                source = f"{a}/{b}{sign}{c}/{d}"
                result = calculate({"operation": "evaluate", "expression": source})
                expected = Fraction(a, b) + (1 if sign == "+" else -1) * Fraction(c, d)
                self.assertEqual(Fraction(result["exact"]), expected)
                self.assertNotEqual(result["input"], result["latex"])
                self.assertEqual(result["steps"][0]["label"], "commonDenominator")
                self.assertEqual(result["steps"][-1]["label"], "combineFractions")

    def test_polynomial_steps_handle_double_roots_and_no_real_roots(self):
        for expression_text, expected in [("2*x**2-8", "{-2, 2}"), ("x**2-2*x+1", "{1}"), ("x**2+4", "EmptySet"), ("0*x", "Reals"), ("5", "EmptySet")]:
            result = calculate({"operation": "solve", "expression": expression_text})
            self.assertEqual(result["exact"], expected)
            self.assertEqual(result["steps"][-1]["label"], "realSolutions")

    def test_calculus_steps_keep_constant_and_verification(self):
        derivative = calculate({"operation": "differentiate", "expression": "x**3-4*x"})
        self.assertEqual(len(derivative["steps"]), 3)
        integral = calculate({"operation": "integrate", "expression": "2*x"})
        self.assertIn("+ C", integral["steps"][0]["latex"])
        self.assertEqual(integral["steps"][-1]["label"], "checkDerivative")

    def test_nested_arithmetic_steps(self):
        result = calculate({"operation": "evaluate", "expression": "sqrt(5**2+12**2)"})
        self.assertEqual(result["exact"], "13")
        self.assertGreaterEqual(len(result["steps"]), 3)
        self.assertTrue(result["steps"][-1]["latex"].endswith("= 13"))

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
