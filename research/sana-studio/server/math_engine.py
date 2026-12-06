import ast
import json
import math
import sys

import sympy as s


FUNCTIONS = {"sqrt": s.sqrt, "sin": s.sin, "cos": s.cos, "tan": s.tan, "log": s.log, "exp": s.exp, "abs": s.Abs}


def bounded(value):
    if value.is_Integer and int(value).bit_length() > 4096:
        raise ValueError("complexity")
    return value


def expression(text, variable, evaluate=True):
    if not isinstance(text, str) or not text or len(text) > 300:
        raise ValueError("expression")
    tree = ast.parse(text, mode="eval")
    if sum(1 for _ in ast.walk(tree)) > 100:
        raise ValueError("complexity")

    def visit(node):
        if isinstance(node, ast.Constant) and type(node.value) in (int, float):
            if not math.isfinite(node.value) or abs(node.value) > 1_000_000:
                raise ValueError("number")
            return s.Rational(str(node.value))
        if isinstance(node, ast.Name):
            if node.id == variable:
                return s.Symbol(variable, real=True)
            if node.id in ("pi", "E"):
                return {"pi": s.pi, "E": s.E}[node.id]
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
            value = visit(node.operand)
            return s.Mul(-1, value, evaluate=evaluate) if isinstance(node.op, ast.USub) else value
        if isinstance(node, ast.BinOp):
            left, right = visit(node.left), visit(node.right)
            if isinstance(node.op, ast.Add):
                return bounded(s.Add(left, right, evaluate=evaluate))
            if isinstance(node.op, ast.Sub):
                return bounded(s.Add(left, s.Mul(-1, right, evaluate=evaluate), evaluate=evaluate))
            if isinstance(node.op, ast.Mult):
                return bounded(s.Mul(left, right, evaluate=evaluate))
            if isinstance(node.op, ast.Div):
                if right == 0:
                    raise ValueError("division_by_zero")
                return bounded(s.Mul(left, s.Pow(right, -1, evaluate=evaluate), evaluate=evaluate))
            if isinstance(node.op, ast.Pow):
                if not right.is_number or not right.is_real or abs(float(right)) > 12:
                    raise ValueError("exponent")
                return bounded(s.Pow(left, right, evaluate=evaluate))
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in FUNCTIONS:
            if node.keywords or len(node.args) != 1:
                raise ValueError("arguments")
            argument = visit(node.args[0])
            if node.func.id == "exp" and argument.is_number and abs(float(argument)) > 100:
                raise ValueError("complexity")
            return bounded(FUNCTIONS[node.func.id](argument, evaluate=evaluate))
        raise ValueError("unsupported")

    return visit(tree.body)


def derivation(payload, value, result, symbol):
    source = payload["expression"]
    operation = payload["operation"]
    original = s.latex(expression(source, str(symbol), evaluate=False))
    steps = []
    if operation == "evaluate":
        root = ast.parse(source, mode="eval").body
        if isinstance(root, ast.BinOp) and isinstance(root.op, (ast.Add, ast.Sub)):
            left = expression(ast.unparse(root.left), str(symbol))
            right = expression(ast.unparse(root.right), str(symbol))
            if left.is_Rational and right.is_Rational and (left.q > 1 or right.q > 1):
                denominator = s.ilcm(left.q, right.q)
                sign = -1 if isinstance(root.op, ast.Sub) else 1
                numerator = s.Add(left.p * (denominator // left.q), sign * right.p * (denominator // right.q), evaluate=False)
                converted = s.Mul(numerator, s.Pow(denominator, -1, evaluate=False), evaluate=False)
                steps.append({"label": "commonDenominator", "latex": f"D = {denominator}"})
                steps.append({"label": "combineFractions", "latex": original + " = " + s.latex(converted) + " = " + s.latex(result)})
                return original, steps
        def collect(node):
            for child in ast.iter_child_nodes(node):
                collect(child)
            if isinstance(node, (ast.BinOp, ast.Call)):
                text = ast.unparse(node)
                before = s.latex(expression(text, str(symbol), evaluate=False))
                after = s.latex(expression(text, str(symbol)))
                if before != after:
                    steps.append({"label": "calculate", "latex": before + " = " + after})
        collect(root)
        if not steps:
            steps.append({"label": "calculate", "latex": original + " = " + s.latex(result)})
        return original, steps[-8:]
    if operation == "solve":
        steps.append({"label": "equation", "latex": s.latex(value) + " = 0"})
        if value != 0 and s.degree(value, symbol) == 2:
            a, b, c = s.Poly(value, symbol).all_coeffs()
            discriminant = s.simplify(b ** 2 - 4 * a * c)
            steps.append({"label": "discriminant", "latex": f"D = ({s.latex(b)})^2 - 4 \\cdot ({s.latex(a)}) \\cdot ({s.latex(c)}) = {s.latex(discriminant)}"})
            if discriminant >= 0:
                steps.append({"label": "quadraticFormula", "latex": f"{symbol} = \\frac{{-({s.latex(b)}) \\pm \\sqrt{{{s.latex(discriminant)}}}}}{{2 \\cdot ({s.latex(a)})}}"})
        elif value != 0 and s.degree(value, symbol) == 1:
            a, b = s.Poly(value, symbol).all_coeffs()
            steps.append({"label": "isolateVariable", "latex": f"{symbol} = \\frac{{-({s.latex(b)})}}{{{s.latex(a)}}}"})
        steps.append({"label": "realSolutions", "latex": f"{symbol} \\in {s.latex(result)}"})
    elif operation == "differentiate":
        for term in s.Add.make_args(value):
            steps.append({"label": "differentiateTerm", "latex": f"\\frac{{d}}{{d{symbol}}}\\left({s.latex(term)}\\right) = {s.latex(s.diff(term, symbol))}"})
        steps.append({"label": "result", "latex": f"f'({symbol}) = {s.latex(result)}"})
    elif operation == "integrate":
        steps.append({"label": "antiderivative", "latex": f"\\int \\left({s.latex(value)}\\right) d{symbol} = {s.latex(result)} + C"})
        steps.append({"label": "checkDerivative", "latex": f"\\frac{{d}}{{d{symbol}}}\\left({s.latex(result)} + C\\right) = {s.latex(value)}"})
    else:
        steps.append({"label": "simplify", "latex": original + " = " + s.latex(result)})
    return original, steps


def calculate(payload):
    variable = payload.get("variable", "x")
    if variable not in ("x", "y", "t", "r", "n"):
        raise ValueError("variable")
    value = expression(payload["expression"], variable)
    symbol = s.Symbol(variable, real=True)
    operation = payload["operation"]
    if operation == "solve":
        if not value.is_polynomial(symbol) or s.degree(value, symbol) > 4:
            raise ValueError("unsupported_equation")
        result = s.solveset(value, symbol, domain=s.S.Reals)
        if isinstance(result, s.FiniteSet) and any(s.simplify(value.subs(symbol, root)) != 0 for root in result):
            raise ValueError("verification")
    elif operation == "differentiate":
        result = s.diff(value, symbol)
    elif operation == "integrate":
        result = s.integrate(value, symbol)
        if result.has(s.Integral) or s.simplify(s.diff(result, symbol) - value) != 0:
            raise ValueError("verification")
    elif operation == "evaluate":
        if value.free_symbols:
            raise ValueError("missing_values")
        result = s.simplify(value)
    elif operation == "simplify":
        result = s.simplify(value)
    else:
        raise ValueError("operation")
    if result.has(s.zoo, s.nan, s.oo, -s.oo):
        raise ValueError("undefined")
    original, steps = derivation(payload, value, result, symbol)
    return {"operation": operation, "input": original, "exact": str(result), "latex": s.latex(result), "variable": variable, "steps": steps}


if __name__ == "__main__":
    try:
        result = calculate(json.load(sys.stdin))
        print(json.dumps(result, ensure_ascii=False))
    except (ValueError, TypeError, KeyError, SyntaxError, OverflowError, RecursionError):
        print(json.dumps({"error": "unsupported"}))
