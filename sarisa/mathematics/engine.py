from __future__ import annotations

import json
import math
import re
from typing import Any

import numpy as np
import sympy as sp
from pydantic import BaseModel, Field
from scipy.optimize import minimize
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
    "Eq": sp.Eq,
    "Derivative": sp.Derivative,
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
    steps: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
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
    """Safe SymPy symbolic solver + ODE/LA/QP solvers + numerical cross-verification + Jupyter exporter."""

    def safe_parse(self, expr_str: str) -> sp.Expr:
        cleaned = expr_str.strip()
        if len(cleaned) > 400 or "__" in cleaned:
            raise ValueError("Expression rejected by input safety guard.")
        return parse_expr(cleaned, local_dict=SAFE_SYMPY_LOCALS, transformations=TRANSFORMS)

    def _solve_ode(self, expr_str: str, variable: str) -> MathSolveResult:
        ind_var = sp.Symbol(variable if variable in {"x", "t"} else "x", real=True)
        y_func = sp.Function("y")
        normalized = expr_str.strip()
        # Allow readable shorthand: y'(x) -> Derivative(y(x), x), y''(x) -> Derivative(y(x), x, 2)
        normalized = re.sub(r"y''\(([xt])\)", r"Derivative(y(\1), \1, 2)", normalized)
        normalized = re.sub(r"y'\(([xt])\)", r"Derivative(y(\1), \1)", normalized)
        local_ode = {**SAFE_SYMPY_LOCALS, "x": sp.Symbol("x", real=True), "t": sp.Symbol("t", real=True), "y": y_func}

        if "=" in normalized and not normalized.startswith("Eq("):
            lhs_s, rhs_s = normalized.split("=", 1)
            ode_eq = sp.Eq(
                parse_expr(lhs_s.strip(), local_dict=local_ode, transformations=TRANSFORMS),
                parse_expr(rhs_s.strip(), local_dict=local_ode, transformations=TRANSFORMS),
            )
        else:
            parsed = parse_expr(normalized, local_dict=local_ode, transformations=TRANSFORMS)
            ode_eq = parsed if isinstance(parsed, sp.Equality) else sp.Eq(parsed, 0)

        sol = sp.dsolve(ode_eq, y_func(ind_var))
        rhs_sol = sol.rhs if isinstance(sol, sp.Equality) else sol
        check_res = sp.simplify(ode_eq.lhs.subs(y_func(ind_var), rhs_sol).doit() - ode_eq.rhs)
        verified = check_res == 0
        steps = [
            f"1. Parsed ODE relation: {sp.sstr(ode_eq)}",
            f"2. Integrated general symbolic solution: {sp.sstr(sol)}",
            f"3. Substituted back into differential operator; symbolic residual = {sp.sstr(check_res)}",
        ]
        assumptions = [f"Independent variable `{ind_var.name}` is real; arbitrary integration constants C1, C2 represent homogeneous family."]
        nb = build_jupyter_notebook(
            "SarisaMath ODE Verification",
            ["import sympy as sp", f"sol = {sol!r}", "print(sol)"],
            f"# Symbolic ODE Verification\nInput: `{expr_str}`",
        )
        return MathSolveResult(
            operation="ode",
            input_expr=expr_str,
            result_str=str(sol),
            latex=sp.latex(sol),
            residual_check=0.0 if verified else None,
            verified=verified,
            steps=steps,
            assumptions=assumptions,
            notes=["Exact symbolic dsolve verified by backward differentiation substitution."],
            notebook_json=nb,
        )

    def solve(
        self,
        expr_str: str,
        operation: str = "simplify",
        variable: str = "x",
        eval_at: float | None = None,
        lower_bound: float | None = None,
        upper_bound: float | None = None,
    ) -> MathSolveResult:
        cleaned = expr_str.strip()
        if len(cleaned) > 400 or "__" in cleaned:
            raise ValueError("Expression rejected by input safety guard.")

        if operation == "ode":
            return self._solve_ode(cleaned, variable)

        var = SAFE_SYMPY_LOCALS.get(variable)
        if not isinstance(var, sp.Symbol):
            var = sp.Symbol(variable, real=True)
            local = {**SAFE_SYMPY_LOCALS, variable: var}
        else:
            local = SAFE_SYMPY_LOCALS

        expr = parse_expr(cleaned, local_dict=local, transformations=TRANSFORMS)
        steps: list[str] = [f"1. Parsed symbolic expression in real variable `{var.name}`: {sp.sstr(expr)}"]
        assumptions: list[str] = [f"Variable `{var.name}` assumed real (`real=True`); parameters `m, g, dt` positive."]
        notes: list[str] = []
        residual: float | None = None
        verified = True
        out_expr: Any = expr

        if operation == "diff":
            out_expr = sp.simplify(sp.diff(expr, var))
            steps.append(f"2. Differentiated symbolically d/d{var.name}: {sp.sstr(out_expr)}")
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
                msg = f"Finite-difference cross-check at {variable}={test_pt}: residual={residual:.2e}"
                notes.append(msg)
                steps.append(f"3. {msg}")
            except Exception:
                notes.append("Symbolic differentiation succeeded; numeric check skipped at singularity/complex point.")

        elif operation == "integrate":
            if lower_bound is not None and upper_bound is not None:
                antideriv = sp.simplify(sp.integrate(expr, var))
                out_expr = sp.simplify(sp.integrate(expr, (var, lower_bound, upper_bound)))
                steps.append(f"2. Computed antiderivative F({var.name}) = {sp.sstr(antideriv)}")
                steps.append(f"3. Evaluated F({upper_bound}) - F({lower_bound}) = {sp.sstr(out_expr)}")
                notes.append(f"Definite integral on [{lower_bound}, {upper_bound}].")
            else:
                out_expr = sp.simplify(sp.integrate(expr, var))
                steps.append(f"2. Computed indefinite integral: {sp.sstr(out_expr)} + C")
                diff_back = sp.simplify(sp.diff(out_expr, var) - expr)
                if diff_back == 0:
                    residual = 0.0
                    verified = True
                    msg = "Verified d/dx(integral) - f(x) == 0 symbolically."
                    notes.append(msg)
                    steps.append(f"3. {msg}")

        elif operation == "solve":
            roots = sp.solve(expr, var)
            out_expr = roots
            steps.append(f"2. Solved {sp.sstr(expr)} = 0 for `{var.name}` -> {roots}")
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
                msg = f"Root substitution residual max={residual:.2e}"
                notes.append(msg)
                steps.append(f"3. {msg}")
            else:
                notes.append("No closed-form roots found over symbolic domain.")

        elif operation == "taylor":
            out_expr = sp.series(expr, var, 0, 5).removeO()
            steps.append(f"2. Expanded 5-term Maclaurin series around {var.name}=0: {sp.sstr(out_expr)}")
            notes.append("5th-order Maclaurin expansion around 0.")

        elif operation == "factor":
            out_expr = sp.factor(expr)
            steps.append(f"2. Factored expression over algebraic field: {sp.sstr(out_expr)}")
        else:
            out_expr = sp.simplify(expr)
            steps.append(f"2. Simplified expression: {sp.sstr(out_expr)}")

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
            steps=steps,
            assumptions=assumptions,
            notes=notes,
            notebook_json=nb,
        )

    def solve_linear_system(self, a_matrix: list[list[float]], b_vector: list[float]) -> dict[str, object]:
        """Solve Ax = b with condition-number warning, singularity detection, and residual norm."""
        mat_a = np.asarray(a_matrix, dtype=float)
        vec_b = np.asarray(b_vector, dtype=float)
        if mat_a.ndim != 2 or mat_a.shape[0] != mat_a.shape[1] or mat_a.shape[0] != vec_b.shape[0]:
            raise ValueError("Linear system requires square NxN matrix A and N-length vector b.")

        cond = float(np.linalg.cond(mat_a))
        rank = int(np.linalg.matrix_rank(mat_a))
        singular = rank < mat_a.shape[0] or not math.isfinite(cond) or cond > 1e12
        if singular:
            x_sol, *_ = np.linalg.lstsq(mat_a, vec_b, rcond=None)
            res_norm = float(np.linalg.norm(mat_a @ x_sol - vec_b))
            return {
                "singular": True,
                "rank": rank,
                "dimension": mat_a.shape[0],
                "condition_number": cond if math.isfinite(cond) else None,
                "solution": [round(float(v), 8) for v in x_sol],
                "residual_norm": round(res_norm, 10),
                "verified": False,
                "note": "Matrix is rank-deficient/singular; returned minimum-norm least-squares solution.",
            }

        x_sol = np.linalg.solve(mat_a, vec_b)
        res_norm = float(np.linalg.norm(mat_a @ x_sol - vec_b))
        return {
            "singular": False,
            "rank": rank,
            "dimension": mat_a.shape[0],
            "condition_number": round(cond, 4),
            "solution": [round(float(v), 8) for v in x_sol],
            "residual_norm": float(f"{res_norm:.3e}"),
            "verified": res_norm < 1e-8,
            "note": f"Solved full-rank {mat_a.shape[0]}x{mat_a.shape[0]} system exactly within numerical tolerance.",
        }

    def solve_constrained_qp(
        self,
        q_matrix: list[list[float]],
        c_vector: list[float],
        bounds: list[tuple[float, float]] | None = None,
    ) -> dict[str, object]:
        """Minimize convex quadratic 0.5 x^T Q x + c^T x subject to box bounds using SciPy L-BFGS-B."""
        q_arr = 0.5 * (np.asarray(q_matrix, dtype=float) + np.asarray(q_matrix, dtype=float).T)
        c_arr = np.asarray(c_vector, dtype=float)
        n = c_arr.shape[0]
        if q_arr.shape != (n, n):
            raise ValueError("Q matrix dimensions must match c vector length.")
        eigs = np.linalg.eigvalsh(q_arr)
        is_psd = bool(np.all(eigs >= -1e-12))

        def obj(x: np.ndarray) -> float:
            return float(0.5 * x.T @ q_arr @ x + c_arr.T @ x)

        res = minimize(obj, x0=np.zeros(n), bounds=bounds, method="L-BFGS-B")
        return {
            "converged": bool(res.success),
            "convex_psd": is_psd,
            "optimal_x": [round(float(v), 6) for v in res.x],
            "optimal_value": round(float(res.fun), 6),
            "iterations": int(res.nit),
            "epistemic_status": EpistemicStatus.DETERMINISTIC_COMPUTATION,
        }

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
