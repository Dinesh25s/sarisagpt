import pytest

from sarisa.mathematics.engine import MathVerifier
from sarisa.physics.engine import PhysicsEngine


def test_sympy_calculus_and_matrix_eigens() -> None:
    mv = MathVerifier()
    deriv = mv.solve("x^3 + sin(2*x)", operation="diff", variable="x", eval_at=1.0)
    assert deriv.verified is True
    assert deriv.residual_check is not None
    assert deriv.residual_check < 1e-5
    assert "cos" in deriv.result_str
    assert len(deriv.steps) >= 2
    assert len(deriv.assumptions) >= 1
    assert "notebook_json" in deriv.model_dump()

    integ = mv.solve("3*x^2", operation="integrate", variable="x", lower_bound=0.0, upper_bound=2.0)
    assert integ.numeric_eval == pytest.approx(8.0, abs=1e-6)

    roots = mv.solve("x^2 - 5*x + 6", operation="solve", variable="x")
    assert roots.verified is True
    assert "2" in roots.result_str and "3" in roots.result_str

    ode = mv.solve("y'(x) + 2*y(x) = 0", operation="ode", variable="x")
    assert ode.verified is True
    assert ode.residual_check == 0.0
    assert "exp(-2*x)" in ode.result_str

    la_ok = mv.solve_linear_system([[3.0, 1.0], [1.0, 2.0]], [9.0, 8.0])
    assert la_ok["singular"] is False
    assert la_ok["verified"] is True
    assert la_ok["solution"] == pytest.approx([2.0, 3.0], abs=1e-6)

    la_sing = mv.solve_linear_system([[1.0, 2.0], [2.0, 4.0]], [3.0, 6.0])
    assert la_sing["singular"] is True

    qp = mv.solve_constrained_qp([[2.0, 0.0], [0.0, 2.0]], [-4.0, -6.0], bounds=[(0.0, 1.5), (0.0, 2.0)])
    assert qp["converged"] is True
    assert qp["convex_psd"] is True
    # Unconstrained optimum is (2, 3), constrained upper bounds clamp to (1.5, 2.0)
    assert qp["optimal_x"] == pytest.approx([1.5, 2.0], abs=1e-4)

    eigen = mv.matrix_eigen_analysis([[-2.0, 1.0], [0.0, -3.0]])
    assert eigen["continuous_time_hurwitz_stable"] is True
    assert eigen["determinant"] == pytest.approx(6.0, abs=1e-6)


def test_physics_dimensional_consistency_and_rk4() -> None:
    pe = PhysicsEngine()
    ok_force = pe.check_dimensions("N", "kg*m/s^2")
    assert ok_force.consistent is True

    bad_energy = pe.check_dimensions("J", "kg*m/s")
    assert bad_energy.consistent is False

    osc = pe.simulate_damped_oscillator(mass_kg=2.0, stiffness_k=8.0, damping_c=1.0, x0_m=1.0, duration_s=3.0)
    assert osc.regime == "underdamped"
    assert osc.damping_ratio_zeta == pytest.approx(0.125, abs=1e-4)
    # Damped energy decays monotonically compared to initial 4.0 J
    assert osc.energy_j[-1] < osc.energy_j[0]

    crit = pe.simulate_damped_oscillator(mass_kg=1.0, stiffness_k=4.0, damping_c=4.0, x0_m=1.0, duration_s=2.0)
    assert crit.regime == "critically_damped"
    assert crit.damping_ratio_zeta == pytest.approx(1.0, abs=1e-4)

    aero = pe.analyze_multirotor_hover(mass_kg=2.5, rotor_count=4, prop_diameter_m=0.38)
    assert aero.hover_power_w > 120.0
    assert aero.tip_mach < 0.7
