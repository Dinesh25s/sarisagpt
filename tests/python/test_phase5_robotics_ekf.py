import pytest

from sarisa.robotics.engine import RoboticsAnalyzer
from sarisa.simulation.ekf_precision_landing import EkfLandingConfig, run_ekf_precision_landing

SAMPLE_URDF = """
<robot name="sarisa_quad_arm">
  <link name="base_link"/>
  <link name="arm_link1"/>
  <link name="camera_mount"/>
  <joint name="arm_joint" type="revolute">
    <parent link="base_link"/>
    <child link="arm_link1"/>
    <limit lower="-1.5" upper="1.5" effort="12" velocity="3.0"/>
  </joint>
</robot>
"""


def test_urdf_analyzer_kinematics_and_safety() -> None:
    ra = RoboticsAnalyzer()
    rep = ra.analyze_urdf(SAMPLE_URDF)
    assert rep.robot_name == "sarisa_quad_arm"
    assert rep.link_count == 3
    assert "camera_mount" in rep.orphan_links

    fk = ra.planar_2dof_fk_and_jacobian(1.0, 1.0, 0.0, 0.0)
    assert fk.end_effector_x_m == pytest.approx(2.0, abs=1e-5)
    assert fk.near_singularity is True  # stretched straight singularity

    interlock = ra.verify_actuation_interlock(human_approved=True)
    assert interlock["actuation_allowed"] is False


def test_flagship_ekf_precision_landing_beats_baselines() -> None:
    res = run_ekf_precision_landing(
        EkfLandingConfig(
            gust_magnitude_mps2=1.2,
            tag_dropout_start_s=6.0,
            tag_dropout_end_s=9.0,
        )
    )
    assert res.positive_definite_ok is True
    assert res.ekf_rmse_m < res.raw_gps_rmse_m
    assert res.ekf_rmse_m < res.complementary_rmse_m
    assert res.ekf_improvement_vs_raw_pct > 50.0
    assert "sarisa_ekf_landing_node.py" in res.artifacts
    assert "precision_landing.launch.py" in res.artifacts
    assert "Dockerfile.ros2_ekf" in res.artifacts
    assert res.sitl_status["physical_actuation_locked"] is True
