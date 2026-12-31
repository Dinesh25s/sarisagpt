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
    assert "notebook_json" in deriv.model_dump()

    integ = mv.solve("3*x^2", operation="integrate", variable="x", lower_bound=0.0, upper_bound=2.0)
    assert integ.numeric_eval == pytest.approx(8.0, abs=1e-6)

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

    aero = pe.analyze_multirotor_hover(mass_kg=2.5, rotor_count=4, prop_diameter_m=0.38)
    assert aero.hover_power_w > 120.0
    assert aero.tip_mach < 0.7
