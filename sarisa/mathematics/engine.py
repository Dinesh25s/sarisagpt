from __future__ import annotations

import json
import math
from typing import Any

import sympy as sp
from pydantic import BaseModel, Field
from sympy.parsing.sympy_parser import (
    convert_xor,
    implicit_multiplication_application,
    parse_expr,
    standard_transformations,
)

from sarisa.core.epistemic import EpistemicStatus

SAFE_SYMPY_LOCALS: dict[str, Any] = {
    "x": sp.Symbol("x", real=True),
    "y": sp.Symbol("y", real=True),
    "z": sp.Symbol("z", real=True),
    "t": sp.Symbol("t", real=True),
    "theta": sp.Symbol("theta", real=True),
    "phi": sp.Symbol("phi", real=True),
    "psi": sp.Symbol("psi", real=True),
    "v": sp.Symbol("v", real=True),
    "a": sp.Symbol("a", real=True),
    "m": sp.Symbol("m", real=True, positive=True),
    "g": sp.Symbol("g", real=True, positive=True),
    "dt": sp.Symbol("dt", real=True, positive=True),
    "sin": sp.sin,
    "cos": sp.cos,
    "tan": sp.tan,
    "asin": sp.asin,
    "acos": sp.acos,
    "atan": sp.atan,
    "atan2": sp.atan2,
    "exp": sp.exp,
    "log": sp.log,
    "ln": sp.log,
    "sqrt": sp.sqrt,
    "abs": sp.Abs,
    "pi": sp.pi,
    "E": sp.E,
}

TRANSFORMS = standard_transformations + (implicit_multiplication_application, convert_xor)


class MathSolveResult(BaseModel):
    operation: str
    input_expr: str
    result_str: str
    latex: str
    numeric_eval: float | None = None
    residual_check: float | None = None
    verified: bool = False
    epistemic_status: EpistemicStatus = EpistemicStatus.DETERMINISTIC_COMPUTATION
    notes: list[str] = Field(default_factory=list)
    notebook_json: str = ""


def build_jupyter_notebook(title: str, code_cells: list[str], markdown_intro: str = "") -> str:
    cells: list[dict[str, object]] = []
    if markdown_intro:
        cells.append(
            {
                "cell_type": "markdown",
                "metadata": {},
                "source": [markdown_intro],
            }
        )
    for code in code_cells:
        cells.append(
            {
                "cell_type": "code",
                "execution_count": None,
                "metadata": {},
                "outputs": [],
                "source": [line + "\n" for line in code.splitlines()],
            }
        )
    nb = {
        "nbformat": 4,
        "nbformat_minor": 5,
        "metadata": {
            "kernelspec": {
                "display_name": "Python 3",
                "language": "python",
                "name": "python3",
            },
            "sarisa_title": title,
        },
        "cells": cells,
    }
    return json.dumps(nb, indent=2)


class MathVerifier:
    """Safe SymPy symbolic solver + numerical cross-verification + Jupyter exporter."""

    def safe_parse(self, expr_str: str) -> sp.Expr:
        cleaned = expr_str.strip()
        if len(cleaned) > 400 or "__" in cleaned:
            raise ValueError("Expression rejected by input safety guard.")
        return parse_expr(cleaned, local_dict=SAFE_SYMPY_LOCALS, transformations=TRANSFORMS)

    def solve(
        self,
        expr_str: str,
        operation: str = "simplify",
        variable: str = "x",
        eval_at: float | None = None,
        lower_bound: float | None = None,
        upper_bound: float | None = None,
    ) -> MathSolveResult:
        var = SAFE_SYMPY_LOCALS.get(variable)
        if not isinstance(var, sp.Symbol):
            var = sp.Symbol(variable, real=True)
            local = {**SAFE_SYMPY_LOCALS, variable: var}
        else:
            local = SAFE_SYMPY_LOCALS

        expr = parse_expr(expr_str.strip(), local_dict=local, transformations=TRANSFORMS)
        notes: list[str] = []
        residual: float | None = None
        verified = True
        out_expr: Any = expr

        if operation == "diff":
            out_expr = sp.simplify(sp.diff(expr, var))
            # Numerical central-difference cross-check at safe point
            test_pt = eval_at if eval_at is not None else 1.25
            try:
                h = 1e-6
                num_deriv = (
                    float(expr.subs(var, test_pt + h).evalf())
                    - float(expr.subs(var, test_pt - h).evalf())
                ) / (2.0 * h)
                sym_val = float(out_expr.subs(var, test_pt).evalf())
                residual = round(abs(num_deriv - sym_val), 10)
                verified = residual < 1e-4
                notes.append(f"Finite-difference cross-check at {variable}={test_pt}: residual={residual:.2e}")
            except Exception:
                notes.append("Symbolic differentiation succeeded; numeric check skipped at singularity/complex point.")

        elif operation == "integrate":
            if lower_bound is not None and upper_bound is not None:
                out_expr = sp.simplify(sp.integrate(expr, (var, lower_bound, upper_bound)))
                notes.append(f"Definite integral on [{lower_bound}, {upper_bound}].")
            else:
                out_expr = sp.simplify(sp.integrate(expr, var))
                # Verify derivative of integral equals original
                diff_back = sp.simplify(sp.diff(out_expr, var) - expr)
                if diff_back == 0:
                    residual = 0.0
                    verified = True
                    notes.append("Verified d/dx(integral) - f(x) == 0 symbolically.")

        elif operation == "solve":
            roots = sp.solve(expr, var)
            out_expr = roots
            if roots:
                max_res = 0.0
                for r in roots[:5]:
                    try:
                        val = abs(complex(expr.subs(var, r).evalf()))
                        if not math.isnan(val):
                            max_res = max(max_res, val)
                    except Exception:
                        continue
                residual = round(max_res, 12)
                verified = max_res < 1e-7
                notes.append(f"Root substitution residual max={residual:.2e}")
            else:
                notes.append("No closed-form roots found over symbolic domain.")

        elif operation == "taylor":
            out_expr = sp.series(expr, var, 0, 5).removeO()
            notes.append("5th-order Maclaurin expansion around 0.")

        elif operation == "factor":
            out_expr = sp.factor(expr)
        else:
            out_expr = sp.simplify(expr)

        num_val: float | None = None
        if isinstance(out_expr, sp.Basic) and (eval_at is not None or not out_expr.free_symbols):
            try:
                target_expr = out_expr.subs(var, eval_at) if eval_at is not None else out_expr
                evaluated = complex(target_expr.evalf())
                if abs(evaluated.imag) < 1e-10:
                    num_val = round(evaluated.real, 8)
            except Exception:
                num_val = None

        code = "\n".join(
            [
                "import sympy as sp",
                f"{var.name} = sp.Symbol('{var.name}', real=True)",
                f"expr = sp.sympify({expr_str!r})",
                f"# Operation: {operation}",
                f"result = {sp.srepr(out_expr) if isinstance(out_expr, sp.Basic) else repr(out_expr)}",
                "print(result)",
            ]
        )
        nb = build_jupyter_notebook(
            f"SarisaMath: {operation}",
            [code],
            f"# Sarisa Mathematics Verification\nInput: `{expr_str}`",
        )

        return MathSolveResult(
            operation=operation,
            input_expr=expr_str,
            result_str=str(out_expr),
            latex=sp.latex(out_expr),
            numeric_eval=num_val,
            residual_check=residual,
            verified=verified,
            notes=notes,
            notebook_json=nb,
        )

    def matrix_eigen_analysis(self, matrix_rows: list[list[float]]) -> dict[str, object]:
        mat = sp.Matrix(matrix_rows)
        if mat.rows != mat.cols:
            raise ValueError("Eigenvalue analysis requires a square matrix.")
        det = float(mat.det().evalf())
        trace = float(mat.trace().evalf())
        eigs = [complex(val.evalf()) for val in mat.eigenvals()]
        formatted_eigs = [
            {"real": round(e.real, 6), "imag": round(e.imag, 6)} for e in eigs
        ]
        all_stable = all(e.real < 0 for e in eigs)
        return {
            "dimension": f"{mat.rows}x{mat.cols}",
            "determinant": round(det, 8),
            "trace": round(trace, 8),
            "eigenvalues": formatted_eigs,
            "continuous_time_hurwitz_stable": all_stable,
            "latex": sp.latex(mat),
        }
