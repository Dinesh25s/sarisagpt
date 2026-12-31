from __future__ import annotations

import math
import xml.etree.ElementTree as ET

import numpy as np
from pydantic import BaseModel, Field

from sarisa.core.config import SarisaSettings, get_settings
from sarisa.core.epistemic import EpistemicStatus
from sarisa.security.guards import check_physical_actuation_allowed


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
    warnings: list[str] = Field(default_factory=list)
    epistemic_status: EpistemicStatus = EpistemicStatus.DETERMINISTIC_COMPUTATION


class KinematicsResult(BaseModel):
    end_effector_x_m: float
    end_effector_y_m: float
    jacobian_2x2: list[list[float]]
    condition_number: float
    near_singularity: bool
    epistemic_status: EpistemicStatus = EpistemicStatus.DETERMINISTIC_COMPUTATION


class RoboticsAnalyzer:
    """Deterministic URDF/Xacro inspection, manipulator FK/Jacobian, ROS 2 QoS audit & safety gate."""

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
