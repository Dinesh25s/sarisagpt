from __future__ import annotations

import math
import re

from pydantic import BaseModel, Field

from sarisa.core.epistemic import EpistemicStatus

# 7 SI Base Dimensions: [M, L, T, I, Theta, N, J]
UNIT_VECTORS: dict[str, tuple[int, ...]] = {
    "1": (0, 0, 0, 0, 0, 0, 0),
    "rad": (0, 0, 0, 0, 0, 0, 0),
    "deg": (0, 0, 0, 0, 0, 0, 0),
    "kg": (1, 0, 0, 0, 0, 0, 0),
    "m": (0, 1, 0, 0, 0, 0, 0),
    "s": (0, 0, 1, 0, 0, 0, 0),
    "A": (0, 0, 0, 1, 0, 0, 0),
    "K": (0, 0, 0, 0, 1, 0, 0),
    "Hz": (0, 0, -1, 0, 0, 0, 0),
    "N": (1, 1, -2, 0, 0, 0, 0),       # kg*m/s^2
    "J": (1, 2, -2, 0, 0, 0, 0),       # kg*m^2/s^2
    "W": (1, 2, -3, 0, 0, 0, 0),       # kg*m^2/s^3
    "Pa": (1, -1, -2, 0, 0, 0, 0),     # N/m^2
    "V": (1, 2, -3, -1, 0, 0, 0),      # W/A
    "mps": (0, 1, -1, 0, 0, 0, 0),
    "mps2": (0, 1, -2, 0, 0, 0, 0),
}

UNIT_LABELS = ["M(kg)", "L(m)", "T(s)", "I(A)", "Theta(K)", "N(mol)", "J(cd)"]


def _scale_vec(v: tuple[int, ...], power: int) -> tuple[int, ...]:
    return tuple(x * power for x in v)


def _add_vec(a: tuple[int, ...], b: tuple[int, ...], sign: int = 1) -> tuple[int, ...]:
    return tuple(a[i] + sign * b[i] for i in range(7))


def parse_si_unit(unit_expr: str) -> tuple[int, ...]:
    """Parse compound unit string like 'kg*m/s^2' or 'N*m' into 7D SI vector."""
    clean = unit_expr.strip().replace(" ", "")
    if not clean or clean == "1":
        return UNIT_VECTORS["1"]

    vec: tuple[int, ...] = (0, 0, 0, 0, 0, 0, 0)
    parts = re.split(r"([*/])", clean)
    sign = 1
    for tok in parts:
        if tok == "*":
            sign = 1
            continue
        if tok == "/":
            sign = -1
            continue
        if not tok:
            continue
        if "^" in tok:
            base, exp_s = tok.split("^", 1)
            power = int(exp_s)
        else:
            base, power = tok, 1
        if base not in UNIT_VECTORS:
            raise ValueError(f"Unsupported SI unit symbol: `{base}`")
        vec = _add_vec(vec, _scale_vec(UNIT_VECTORS[base], power), sign=sign)
    return vec


class DimensionalReport(BaseModel):
    lhs_unit: str
    rhs_unit: str
    lhs_vector: list[int]
    rhs_vector: list[int]
    consistent: bool
    dimension_summary: str
    epistemic_status: EpistemicStatus = EpistemicStatus.DETERMINISTIC_COMPUTATION


class OscillatorSimResult(BaseModel):
    time_s: list[float]
    position_m: list[float]
    velocity_mps: list[float]
    energy_j: list[float]
    damping_ratio_zeta: float
    natural_freq_rad_s: float
    regime: str
    epistemic_status: EpistemicStatus = EpistemicStatus.EXECUTED_SIMULATION
    validity_limits: list[str] = Field(default_factory=list)


class RotorcraftAeroResult(BaseModel):
    mass_kg: float
    total_thrust_n: float
    hover_power_w: float
    disk_loading_n_m2: float
    thrust_to_weight: float
    reynolds_tip: float
    tip_mach: float
    warnings: list[str] = Field(default_factory=list)
    epistemic_status: EpistemicStatus = EpistemicStatus.DETERMINISTIC_COMPUTATION


class PhysicsEngine:
    """Deterministic SI unit checking, RK4 dynamics simulation & UAV aerodynamics."""

    def check_dimensions(self, lhs_unit: str, rhs_unit: str) -> DimensionalReport:
        v_l = parse_si_unit(lhs_unit)
        v_r = parse_si_unit(rhs_unit)
        parts = [f"{lbl}^{exp}" for lbl, exp in zip(UNIT_LABELS, v_l, strict=True) if exp != 0]
        summary = " * ".join(parts) if parts else "Dimensionless"
        return DimensionalReport(
            lhs_unit=lhs_unit,
            rhs_unit=rhs_unit,
            lhs_vector=list(v_l),
            rhs_vector=list(v_r),
            consistent=(v_l == v_r),
            dimension_summary=summary,
        )

    def simulate_damped_oscillator(
        self,
        mass_kg: float = 1.8,
        stiffness_k: float = 36.0,
        damping_c: float = 6.0,
        x0_m: float = 0.5,
        v0_mps: float = 0.0,
        dt_s: float = 0.02,
        duration_s: float = 4.0,
    ) -> OscillatorSimResult:
        if mass_kg <= 0 or stiffness_k < 0 or damping_c < 0 or dt_s <= 0:
            raise ValueError("Mass and dt must be positive; stiffness/damping must be non-negative.")

        steps = min(2000, max(10, int(duration_s / dt_s)))
        omega_n = math.sqrt(stiffness_k / mass_kg)
        zeta = damping_c / (2.0 * math.sqrt(stiffness_k * mass_kg)) if stiffness_k > 0 else 0.0
        regime = "underdamped" if zeta < 0.99 else ("critically_damped" if zeta <= 1.01 else "overdamped")

        x, v = x0_m, v0_mps
        ts: list[float] = []
        xs: list[float] = []
        vs: list[float] = []
        es: list[float] = []

        def accel(pos: float, vel: float) -> float:
            return (-stiffness_k * pos - damping_c * vel) / mass_kg

        for i in range(steps + 1):
            t = round(i * dt_s, 5)
            ts.append(t)
            xs.append(round(x, 6))
            vs.append(round(v, 6))
            es.append(round(0.5 * mass_kg * v * v + 0.5 * stiffness_k * x * x, 6))

            k1_x, k1_v = v, accel(x, v)
            k2_x, k2_v = v + 0.5 * dt_s * k1_v, accel(x + 0.5 * dt_s * k1_x, v + 0.5 * dt_s * k1_v)
            k3_x, k3_v = v + 0.5 * dt_s * k2_v, accel(x + 0.5 * dt_s * k2_x, v + 0.5 * dt_s * k2_v)
            k4_x, k4_v = v + dt_s * k3_v, accel(x + dt_s * k3_x, v + dt_s * k3_v)

            x += (dt_s / 6.0) * (k1_x + 2 * k2_x + 2 * k3_x + k4_x)
            v += (dt_s / 6.0) * (k1_v + 2 * k2_v + 2 * k3_v + k4_v)

        return OscillatorSimResult(
            time_s=ts,
            position_m=xs,
            velocity_mps=vs,
            energy_j=es,
            damping_ratio_zeta=round(zeta, 5),
            natural_freq_rad_s=round(omega_n, 5),
            regime=regime,
            validity_limits=[
                "Assumes linear spring Hooke regime & viscous velocity damping.",
                "Fixed-step RK4 integration accuracy valid when dt << 0.1 * (2*pi/omega_n).",
            ],
        )

    def analyze_multirotor_hover(
        self,
        mass_kg: float,
        rotor_count: int,
        prop_diameter_m: float,
        rpm: float = 6500.0,
        air_density: float = 1.225,
        figure_of_merit: float = 0.72,
    ) -> RotorcraftAeroResult:
        if mass_kg <= 0 or rotor_count <= 0 or prop_diameter_m <= 0:
            raise ValueError("Physical multirotor parameters must be strictly positive.")
        g = 9.80665
        weight = mass_kg * g
        radius = prop_diameter_m / 2.0
        disk_area = rotor_count * math.pi * radius * radius
        # Ideal Actuator Disk induced power P_i = T^(3/2) / sqrt(2 * rho * A); real hover = P_i / FM
        ideal_power = (weight ** 1.5) / math.sqrt(2.0 * air_density * disk_area)
        hover_power = ideal_power / max(0.3, min(0.95, figure_of_merit))
        disk_loading = weight / disk_area
        v_tip = math.pi * prop_diameter_m * (rpm / 60.0)
        speed_of_sound = 340.3
        tip_mach = v_tip / speed_of_sound
        chord_est = prop_diameter_m * 0.09
        kinematic_visc = 1.48e-5
        re_tip = (v_tip * chord_est) / kinematic_visc

        warnings = [
            f"Momentum theory assumes hover in still ISA air (rho={air_density} kg/m^3) & FM={figure_of_merit}.",
        ]
        if tip_mach > 0.65:
            warnings.append(f"Compressibility warning: tip Mach {tip_mach:.2f} exceeds 0.65 threshold.")
        if hover_power / max(1.0, weight) > 25.0:
            warnings.append("High disk loading limits hover endurance efficiency.")

        return RotorcraftAeroResult(
            mass_kg=mass_kg,
            total_thrust_n=round(weight, 3),
            hover_power_w=round(hover_power, 2),
            disk_loading_n_m2=round(disk_loading, 2),
            thrust_to_weight=round(weight / weight, 2),
            reynolds_tip=round(re_tip, 0),
            tip_mach=round(tip_mach, 4),
            warnings=warnings,
        )
