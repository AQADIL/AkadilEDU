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


def expression(text, variable):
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
            return -value if isinstance(node.op, ast.USub) else value
        if isinstance(node, ast.BinOp):
            left, right = visit(node.left), visit(node.right)
            if isinstance(node.op, ast.Add):
                return bounded(left + right)
            if isinstance(node.op, ast.Sub):
                return bounded(left - right)
            if isinstance(node.op, ast.Mult):
                return bounded(left * right)
            if isinstance(node.op, ast.Div):
                if right == 0:
                    raise ValueError("division_by_zero")
                return bounded(left / right)
            if isinstance(node.op, ast.Pow):
                if not right.is_number or not right.is_real or abs(float(right)) > 12:
                    raise ValueError("exponent")
                return bounded(left ** right)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in FUNCTIONS:
            if node.keywords or len(node.args) != 1:
                raise ValueError("arguments")
            argument = visit(node.args[0])
            if node.func.id == "exp" and argument.is_number and abs(float(argument)) > 100:
                raise ValueError("complexity")
            return bounded(FUNCTIONS[node.func.id](argument))
        raise ValueError("unsupported")

    return visit(tree.body)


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
    return {"operation": operation, "input": s.latex(value), "exact": str(result), "latex": s.latex(result), "variable": variable}


if __name__ == "__main__":
    try:
        result = calculate(json.load(sys.stdin))
        print(json.dumps(result, ensure_ascii=False))
    except (ValueError, TypeError, KeyError, SyntaxError, OverflowError, RecursionError):
        print(json.dumps({"error": "unsupported"}))
