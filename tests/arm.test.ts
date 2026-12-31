import { test } from "vitest";
import assert from "node:assert/strict";
import { inverse, tip } from "@/components/arm/model.js";
test("upright and horizontal reference poses", () => {
  assert.deepEqual(tip([0, 0, 0]), [0, 0, 760]);
  assert.ok(Math.abs(tip([90, 0, 90])[1] - 280) < 1e-8);
});
test("reachable positions round trip", () => {
  for (let y = -160; y <= 160; y += 40)
    for (let a = -60; a <= 60; a += 10)
      for (let b = -120; b <= 120; b += 10) {
        const xyz = tip([y, a, b]),
          solution = inverse(xyz);
        assert.ok(solution);
        assert.ok(
          Math.hypot(...tip(solution).map((v, i) => v - xyz[i])) < 1e-6,
        );
      }
});
test("outside reach", () => assert.equal(inverse([999, 0, 0]), undefined));
import { calculateExample } from "@/lib/example-calculations";
test("static torque scales with mass and distance", () => {
  const query =
    "Calculate the torque on a robotic joint with a 2 kg load on a horizontal 0.4 m link";
  assert.match(calculateExample(query)!, /7.84532 N·m/);
  assert.match(
    calculateExample(query.replace("2 kg", "4 kg"))!,
    /15.69064 N·m/,
  );
  assert.equal(calculateExample(query.replace("kg", "lb")), undefined);
});
test("quadratic gradient uses the mixed coefficient", () => {
  assert.match(
    calculateExample(
      "Find the gradient of a polynomial function f(x,y) = x^2 + 3*x*y + y^2",
    )!,
    /2x \+ 3y, 3x \+ 2y/,
  );
});
