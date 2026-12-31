from __future__ import annotations

import math
import xml.etree.ElementTree as ET
from typing import Literal

import numpy as np
from pydantic import BaseModel, Field
from scipy.optimize import minimize

from sarisa.core.config import SarisaSettings, get_settings
from sarisa.core.epistemic import EpistemicStatus
from sarisa.security.guards import check_physical_actuation_allowed


class InertiaValidationResult(BaseModel):
    valid: bool
    positive_definite: bool
    triangle_inequality_ok: bool
    warnings: list[str] = Field(default_factory=list)


class UrdfInertiaSynthesis(BaseModel):
    shape: Literal["box", "cylinder", "sphere"]
    axis: Literal["x", "y", "z"] = "z"
    mass_kg: float
    ixx: float
    iyy: float
    izz: float
    ixy: float = 0.0
    ixz: float = 0.0
    iyz: float = 0.0
    validation: InertiaValidationResult
    urdf_xml: str


class UrdfJointInfo(BaseModel):
    name: str
    joint_type: str
    parent: str
    child: str


class UrdfReport(BaseModel):
    robot_name: str
    link_count: int
    joint_count: int
    links: list[str]
    joints: list[UrdfJointInfo]
    orphan_links: list[str]
    inertia_valid: bool = True
    warnings: list[str] = Field(default_factory=list)
    epistemic_status: EpistemicStatus = EpistemicStatus.DETERMINISTIC_COMPUTATION


class KinematicsResult(BaseModel):
    end_effector_x_m: float
    end_effector_y_m: float
    jacobian_2x2: list[list[float]]
    condition_number: float
    near_singularity: bool
    epistemic_status: EpistemicStatus = EpistemicStatus.DETERMINISTIC_COMPUTATION


class Ik2DofResult(BaseModel):
    reachable: bool
    clamped_to_workspace: bool
    theta1_rad: float
    theta2_rad: float
    achieved_x_m: float
    achieved_y_m: float
    position_error_m: float
    near_singularity: bool
    notes: list[str] = Field(default_factory=list)


class PidStepResult(BaseModel):
    kp: float
    ki: float
    kd: float
    overshoot_pct: float
    rise_time_s: float | None
    settling_time_s: float | None
    steady_state_error: float
    iae: float
    stable: bool
    time_s: list[float]
    response: list[float]


class Mpc2DResult(BaseModel):
    horizon: int
    converged: bool
    u_sequence: list[float]
    predicted_positions: list[float]
    predicted_velocities: list[float]
    terminal_error: float
    max_abs_control: float


def validate_inertia_tensor(
    ixx: float,
    iyy: float,
    izz: float,
    ixy: float = 0.0,
    ixz: float = 0.0,
    iyz: float = 0.0,
    tol: float = 1e-12,
) -> InertiaValidationResult:
    """Validate physical rigid-body tensor via Sylvester PD criterion & principal triangle inequality."""
    warnings: list[str] = []
    if ixx <= 0 or iyy <= 0 or izz <= 0:
        warnings.append(f"Diagonal inertias must be strictly positive (got {ixx:.6g}, {iyy:.6g}, {izz:.6g}).")

    mat = np.array(
        [[ixx, ixy, ixz], [ixy, iyy, iyz], [ixz, iyz, izz]],
        dtype=float,
    )
    eigs = np.linalg.eigvalsh(0.5 * (mat + mat.T))
    pos_def = bool(np.all(eigs > tol))
    if not pos_def:
        warnings.append(f"Inertia tensor is not positive-definite (min eigenvalue {float(eigs[0]):.6g}).")

    # Triangle inequality on principal moments (eigenvalues sorted ascending: e0 <= e1 <= e2)
    tri_ok = bool(eigs[0] + eigs[1] + tol >= eigs[2] and eigs[0] > 0)
    if not tri_ok:
        warnings.append(
            "Inertia moments violate physical triangle inequality (I1 + I2 >= I3); likely wrong axis or units."
        )

    return InertiaValidationResult(
        valid=pos_def and tri_ok and not warnings,
        positive_definite=pos_def,
        triangle_inequality_ok=tri_ok,
        warnings=warnings,
    )


def compute_urdf_inertia(
    shape: Literal["box", "cylinder", "sphere"],
    mass_kg: float,
    x_m: float = 0.4,
    y_m: float = 0.3,
    z_m: float = 0.12,
    radius_m: float = 0.1,
    length_m: float = 0.25,
    axis: Literal["x", "y", "z"] = "z",
    origin_xyz: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> UrdfInertiaSynthesis:
    """Compute exact rigid-body inertia tensor with cylinder axis selection & parallel-axis Steiner shift."""
    m = max(1e-4, float(mass_kg))
    if shape == "box":
        x, y, z = max(1e-4, x_m), max(1e-4, y_m), max(1e-4, z_m)
        ixx = (m / 12.0) * (y * y + z * z)
        iyy = (m / 12.0) * (x * x + z * z)
        izz = (m / 12.0) * (x * x + y * y)
    elif shape == "cylinder":
        r, length = max(1e-4, radius_m), max(1e-4, length_m)
        i_axial = 0.5 * m * r * r
        i_trans = (m / 12.0) * (3.0 * r * r + length * length)
        if axis == "x":
            ixx, iyy, izz = i_axial, i_trans, i_trans
        elif axis == "y":
            ixx, iyy, izz = i_trans, i_axial, i_trans
        else:
            ixx, iyy, izz = i_trans, i_trans, i_axial
    else:
        r = max(1e-4, radius_m)
        ixx = iyy = izz = 0.4 * m * r * r

    ox, oy, oz = origin_xyz
    ixx += m * (oy * oy + oz * oz)
    iyy += m * (ox * ox + oz * oz)
    izz += m * (ox * ox + oy * oy)
    ixy = -m * ox * oy
    ixz = -m * ox * oz
    iyz = -m * oy * oz

    val = validate_inertia_tensor(ixx, iyy, izz, ixy=ixy, ixz=ixz, iyz=iyz)
    xml = (
        "<inertial>\n"
        f'  <origin xyz="{ox:.4f} {oy:.4f} {oz:.4f}" rpy="0 0 0" />\n'
        f'  <mass value="{m:.4f}" />\n'
        f'  <inertia ixx="{ixx:.6f}" ixy="{ixy:.6f}" ixz="{ixz:.6f}" '
        f'iyy="{iyy:.6f}" iyz="{iyz:.6f}" izz="{izz:.6f}" />\n'
        "</inertial>"
    )
    return UrdfInertiaSynthesis(
        shape=shape,
        axis=axis,
        mass_kg=m,
        ixx=round(ixx, 6),
        iyy=round(iyy, 6),
        izz=round(izz, 6),
        ixy=round(ixy, 6),
        ixz=round(ixz, 6),
        iyz=round(iyz, 6),
        validation=val,
        urdf_xml=xml,
    )


class RoboticsAnalyzer:
    """Deterministic URDF/Xacro inspection, manipulator FK/IK, PID, MPC, ROS 2 audit & safety gate."""

    def __init__(self, settings: SarisaSettings | None = None) -> None:
        self.settings = settings or get_settings()

    def analyze_urdf(self, xml_content: str) -> UrdfReport:
        root = ET.fromstring(xml_content.strip())
        if root.tag != "robot":
            raise ValueError("Invalid URDF/Xacro root tag (expected <robot>).")

        robot_name = root.attrib.get("name", "unnamed_robot")
        links = [el.attrib.get("name", "") for el in root.findall("link") if el.attrib.get("name")]
        joints: list[UrdfJointInfo] = []
        connected_links: set[str] = set()
        warnings: list[str] = []
        inertia_valid = True

        for link_el in root.findall("link"):
            lname = link_el.attrib.get("name", "unnamed_link")
            inertial = link_el.find("inertial")
            if inertial is None:
                continue
            mass_el = inertial.find("mass")
            if mass_el is not None:
                try:
                    m_val = float(mass_el.attrib.get("value", "0"))
                    if m_val <= 0:
                        inertia_valid = False
                        warnings.append(f"Link `{lname}` has non-positive mass ({m_val}).")
                except ValueError:
                    inertia_valid = False
                    warnings.append(f"Link `{lname}` has non-numeric <mass> value.")
            inert_el = inertial.find("inertia")
            if inert_el is not None:
                try:
                    val = validate_inertia_tensor(
                        ixx=float(inert_el.attrib.get("ixx", "0")),
                        iyy=float(inert_el.attrib.get("iyy", "0")),
                        izz=float(inert_el.attrib.get("izz", "0")),
                        ixy=float(inert_el.attrib.get("ixy", "0")),
                        ixz=float(inert_el.attrib.get("ixz", "0")),
                        iyz=float(inert_el.attrib.get("iyz", "0")),
                    )
                    if not val.valid:
                        inertia_valid = False
                        for w in val.warnings:
                            warnings.append(f"Link `{lname}` inertia error: {w}")
                except ValueError:
                    inertia_valid = False
                    warnings.append(f"Link `{lname}` contains malformed numeric <inertia> attributes.")

        for j in root.findall("joint"):
            jname = j.attrib.get("name", "unnamed_joint")
            jtype = j.attrib.get("type", "fixed")
            parent_el = j.find("parent")
            child_el = j.find("child")
            parent = parent_el.attrib.get("link", "") if parent_el is not None else ""
            child = child_el.attrib.get("link", "") if child_el is not None else ""
            joints.append(UrdfJointInfo(name=jname, joint_type=jtype, parent=parent, child=child))
            if parent:
                connected_links.add(parent)
            if child:
                connected_links.add(child)
            if jtype in ("revolute", "prismatic") and j.find("limit") is None:
                warnings.append(f"Actuated joint `{jname}` ({jtype}) is missing a <limit> tag.")

        orphan_links = [lnk for lnk in links if len(links) > 1 and lnk not in connected_links]
        if orphan_links:
            warnings.append(f"Disconnected orphan link(s): {', '.join(orphan_links)}")

        return UrdfReport(
            robot_name=robot_name,
            link_count=len(links),
            joint_count=len(joints),
            links=links,
            joints=joints,
            orphan_links=orphan_links,
            inertia_valid=inertia_valid,
            warnings=warnings,
        )

    def planar_2dof_fk_and_jacobian(
        self,
        l1_m: float,
        l2_m: float,
        theta1_rad: float,
        theta2_rad: float,
    ) -> KinematicsResult:
        x = l1_m * math.cos(theta1_rad) + l2_m * math.cos(theta1_rad + theta2_rad)
        y = l1_m * math.sin(theta1_rad) + l2_m * math.sin(theta1_rad + theta2_rad)

        j11 = -l1_m * math.sin(theta1_rad) - l2_m * math.sin(theta1_rad + theta2_rad)
        j12 = -l2_m * math.sin(theta1_rad + theta2_rad)
        j21 = l1_m * math.cos(theta1_rad) + l2_m * math.cos(theta1_rad + theta2_rad)
        j22 = l2_m * math.cos(theta1_rad + theta2_rad)

        jac = np.array([[j11, j12], [j21, j22]], dtype=float)
        cond = float(np.linalg.cond(jac))
        near_sing = cond > 50.0 or not math.isfinite(cond)

        return KinematicsResult(
            end_effector_x_m=round(x, 6),
            end_effector_y_m=round(y, 6),
            jacobian_2x2=[[round(j11, 5), round(j12, 5)], [round(j21, 5), round(j22, 5)]],
            condition_number=round(cond, 3) if math.isfinite(cond) else 999999.0,
            near_singularity=near_sing,
        )

    def planar_2dof_ik(
        self,
        l1_m: float,
        l2_m: float,
        target_x_m: float,
        target_y_m: float,
        elbow_up: bool = False,
        damping_lambda: float = 0.05,
    ) -> Ik2DofResult:
        """Closed-form 2-DOF planar IK with boundary clamping and damped least-squares singularity polish."""
        notes: list[str] = []
        r = math.hypot(target_x_m, target_y_m)
        r_min = abs(l1_m - l2_m)
        r_max = l1_m + l2_m
        reachable = r_min - 1e-6 <= r <= r_max + 1e-6
        clamped = False
        tx, ty = target_x_m, target_y_m
        if not reachable:
            clamped = True
            scale = (r_max if r > r_max else max(1e-6, r_min)) / max(1e-9, r)
            tx *= scale
            ty *= scale
            notes.append(f"Target r={r:.3f}m outside [{r_min:.3f}, {r_max:.3f}]m workspace; clamped along ray.")

        cos_q2 = max(-1.0, min(1.0, (tx * tx + ty * ty - l1_m * l1_m - l2_m * l2_m) / (2.0 * l1_m * l2_m)))
        q2 = -math.acos(cos_q2) if elbow_up else math.acos(cos_q2)
        k1 = l1_m + l2_m * math.cos(q2)
        k2 = l2_m * math.sin(q2)
        q1 = math.atan2(ty, tx) - math.atan2(k2, k1)

        # Two steps of damped least-squares refinement around target
        for _ in range(4):
            fk = self.planar_2dof_fk_and_jacobian(l1_m, l2_m, q1, q2)
            err = np.array([tx - fk.end_effector_x_m, ty - fk.end_effector_y_m])
            if np.linalg.norm(err) < 1e-6:
                break
            jac = np.array(fk.jacobian_2x2, dtype=float)
            dq = jac.T @ np.linalg.inv(jac @ jac.T + (damping_lambda ** 2) * np.eye(2)) @ err
            q1 += float(dq[0])
            q2 += float(dq[1])

        fk_final = self.planar_2dof_fk_and_jacobian(l1_m, l2_m, q1, q2)
        pos_err = math.hypot(target_x_m - fk_final.end_effector_x_m, target_y_m - fk_final.end_effector_y_m)
        return Ik2DofResult(
            reachable=reachable,
            clamped_to_workspace=clamped,
            theta1_rad=round(q1, 6),
            theta2_rad=round(q2, 6),
            achieved_x_m=fk_final.end_effector_x_m,
            achieved_y_m=fk_final.end_effector_y_m,
            position_error_m=round(pos_err, 6),
            near_singularity=fk_final.near_singularity,
            notes=notes,
        )

    def simulate_pid_step(
        self,
        kp: float = 12.0,
        ki: float = 4.0,
        kd: float = 5.5,
        mass_kg: float = 1.5,
        damping: float = 1.2,
        dt_s: float = 0.01,
        duration_s: float = 10.0,
    ) -> PidStepResult:
        """Simulate closed-loop step response on unit-step reference with trapezoidal/Euler integration."""
        steps = max(20, min(2000, int(duration_s / dt_s)))
        y = 0.0
        v = 0.0
        integ = 0.0
        prev_err = 1.0
        times: list[float] = []
        resp: list[float] = []
        iae = 0.0

        for k in range(steps + 1):
            t = k * dt_s
            err = 1.0 - y
            integ = max(-50.0, min(50.0, integ + err * dt_s))
            deriv = (err - prev_err) / dt_s if k > 0 else 0.0
            u = kp * err + ki * integ + kd * deriv
            acc = (u - damping * v) / max(1e-4, mass_kg)
            v += acc * dt_s
            y += v * dt_s
            prev_err = err
            iae += abs(err) * dt_s
            times.append(round(t, 4))
            resp.append(round(y, 5))

        peak = max(resp)
        overshoot = max(0.0, (peak - 1.0) * 100.0)
        rise_t = next((t for t, val in zip(times, resp, strict=True) if val >= 0.9), None)
        settling_t: float | None = None
        for idx in range(len(resp) - 1, -1, -1):
            if abs(resp[idx] - 1.0) > 0.02:
                if idx + 1 < len(times):
                    settling_t = times[idx + 1]
                break
        else:
            settling_t = 0.0

        sse = abs(1.0 - resp[-1])
        stable = math.isfinite(resp[-1]) and peak < 5.0 and sse < 0.05
        return PidStepResult(
            kp=kp,
            ki=ki,
            kd=kd,
            overshoot_pct=round(overshoot, 2),
            rise_time_s=rise_t,
            settling_time_s=settling_t,
            steady_state_error=round(sse, 5),
            iae=round(iae, 4),
            stable=stable,
            time_s=times[::5],
            response=resp[::5],
        )

    def solve_linear_mpc_2d(
        self,
        initial_pos: float = 2.0,
        initial_vel: float = 0.0,
        horizon: int = 12,
        dt_s: float = 0.2,
        u_max: float = 3.0,
    ) -> Mpc2DResult:
        """Bounded-control finite-horizon MPC for 1D double integrator state [pos, vel]."""
        n = max(4, min(30, horizon))

        def rollout(u_vec: np.ndarray) -> tuple[list[float], list[float], float]:
            p, v = float(initial_pos), float(initial_vel)
            ps, vs = [p], [v]
            cost = 0.0
            for k in range(n):
                u = float(u_vec[k])
                cost += 4.0 * p * p + 0.5 * v * v + 0.1 * u * u
                p = p + v * dt_s + 0.5 * u * dt_s * dt_s
                v = v + u * dt_s
                ps.append(round(p, 5))
                vs.append(round(v, 5))
            cost += 12.0 * p * p + 3.0 * v * v
            return ps, vs, cost

        res = minimize(
            lambda u_vec: rollout(u_vec)[2],
            x0=np.zeros(n),
            bounds=[(-u_max, u_max)] * n,
            method="L-BFGS-B",
        )
        ps, vs, _ = rollout(res.x)
        return Mpc2DResult(
            horizon=n,
            converged=bool(res.success),
            u_sequence=[round(float(x), 4) for x in res.x],
            predicted_positions=ps,
            predicted_velocities=vs,
            terminal_error=round(abs(ps[-1]), 5),
            max_abs_control=round(float(np.max(np.abs(res.x))), 4),
        )

    def verify_actuation_interlock(self, human_approved: bool = False) -> dict[str, object]:
        allowed, reason = check_physical_actuation_allowed(
            require_human_approval=self.settings.require_human_actuation_approval,
            allow_physical_control=self.settings.allow_physical_hardware_control,
            human_approved=human_approved,
        )
        return {
            "actuation_allowed": allowed,
            "require_human_approval": self.settings.require_human_actuation_approval,
            "allow_physical_control": self.settings.allow_physical_hardware_control,
            "reason": reason,
        }
