/** Limited offline calculations for the workspace examples. Reject unmatched units or extra constraints. */
export function calculateExample(question: string): string | undefined {
  const text = question.trim();
  const torque = text.match(
    /^Calculate the torque on a robotic joint with a (\d+(?:\.\d+)?) kg load on a horizontal (\d+(?:\.\d+)?) m link[.?]?$/i,
  );
  if (torque) {
    const mass = Number(torque[1]),
      length = Number(torque[2]);
    const result = mass * length * 9.80665;
    if (!Number.isFinite(result)) return;
    return `### Static joint torque\n\n**${Number(result.toPrecision(7))} N·m** of holding torque is required to balance the payload alone.\n\nτ = m × g × r = ${mass} kg × 9.80665 m/s² × ${length} m.\n\nAssumes a horizontal massless link and a point load at its tip. Include the link’s own weight, inertia and a safety factor before selecting a motor.`;
  }
  const gradient = text.match(
    /^Find the gradient of a polynomial function f\(x,y\) = x\^2 \+ (\d{1,6})\*x\*y \+ y\^2[.?]?$/i,
  );
  if (gradient) {
    const k = Number(gradient[1]);
    return `### Gradient\n\n**∇f = (2x + ${k}y, ${k}x + 2y)**\n\nHold y constant to differentiate with respect to x, then hold x constant for the second component. Both mixed partial derivatives equal ${k}.`;
  }
  if (/^Design and evaluate an EKF for a mobile robot[.?]?$/i.test(text)) {
    return "### Mobile robot localization\n\nAssume planar motion, wheel odometry and independent position fixes. Estimate x, y and heading θ.\n\n1. Predict displacement using v Δt (cos θ, sin θ) and heading change ω Δt.\n2. Propagate covariance with the motion Jacobian and process noise.\n3. Correct position with each timestamped fix using the position residual and Kalman gain. Use the Joseph covariance update.\n4. Replay a held-out trajectory against ground truth. Compare position RMSE and heading error with odometry alone, including turns and sensor outages.\n\n**Evaluation pending.** No trajectory or sensor noise measurements were supplied.";
  }
}
