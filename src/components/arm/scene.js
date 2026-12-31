import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { rad } from "./model";
export function scene(el) {
  const world = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 5000),
    renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  el.prepend(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minZoom = 0.45;
  controls.maxZoom = 3;
  function reset() {
    camera.position.set(800, 970, 1660);
    camera.zoom = 1;
    controls.target.set(54, 314, 0);
    controls.update();
    camera.updateProjectionMatrix();
  }
  reset();
  world.background = new T.Color(0xf1f3f8);
  world.fog = new T.Fog(0xf1f3f8, 1900, 3200);
  world.add(new T.HemisphereLight(0xffffff, 0x8693ae, 1.75));
  const key = new T.DirectionalLight(0xffffff, 2.15);
  key.position.set(400, 980, 480);
  key.castShadow = true;
  Object.assign(key.shadow.camera, {
    left: -850,
    right: 850,
    top: 850,
    bottom: -850,
    near: 1,
    far: 2200,
  });
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = 1;
  key.shadow.radius = 5;
  world.add(key);
  const rim = new T.DirectionalLight(0xddeaff, 2);
  rim.position.set(-300, 540, -300);
  world.add(rim);
  const grid = new T.GridHelper(6000, 100, 0xbfc6d6, 0xd4d9e4);
  world.add(grid);
  const floor = new T.Mesh(
    new T.PlaneGeometry(6000, 6000),
    new T.ShadowMaterial({ opacity: 0.15 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  world.add(floor);
  const white = 0xe5ebf8,
    dark = 0x222839,
    metal = 0x778298,
    violet = 0x6545fa;
  function group(parent, x = 0, y = 0, z = 0) {
    const o = new T.Group();
    parent.add(o);
    o.position.set(x, y, z);
    return o;
  }
  function mesh(p, g, c, x, y, z) {
    const m = new T.Mesh(
      g,
      new T.MeshStandardMaterial({
        color: c,
        roughness: 0.35,
        metalness: 0.24,
      }),
    );
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    p.add(m);
    return m;
  }
  function box(p, x, y, z, w, h, d, c, r = 4) {
    return mesh(p, new RoundedBoxGeometry(w, h, d, 3, r), c, x, y, z);
  }
  function cyl(p, y, r, h, c, top = r) {
    return mesh(p, new T.CylinderGeometry(top, r, h, 64), c, 0, y, 0);
  }
  cyl(world, 8, 125, 16, dark);
  cyl(world, 25, 114, 20, white, 107);
  for (let i = 0; i < 8; i++) {
    let t = (i * Math.PI) / 4;
    let screw = cyl(world, 37, 6, 5, dark);
    screw.position.set(96 * Math.cos(t), 37, 96 * Math.sin(t));
  }
  cyl(world, 45, 85, 20, dark);
  cyl(world, 54, 86, 6, violet);
  const base = group(world);
  cyl(base, 75, 86, 36, white, 76);
  box(base, 0, 121, 0, 136, 105, 125, white, 26);
  const shoulder = group(base, 0, 160),
    elbow = group(shoulder, 0, 320),
    end = group(elbow, 0, 280);
  function hub(p, r, d) {
    const axle = group(p);
    axle.rotation.x = Math.PI / 2;
    cyl(axle, 0, r, d, dark);
    for (let s of [-1, 1]) {
      cyl(axle, s * (d / 2 + 3), r * 0.93, 8, white);
      cyl(axle, s * (d / 2 + 9), r * 0.77, 6, metal);
      cyl(axle, s * (d / 2 + 13), r * 0.71, 6, dark);
      cyl(axle, s * (d / 2 + 17), r * 0.53, 3, violet);
      cyl(axle, s * (d / 2 + 20), r * 0.44, 5, dark);
      cyl(axle, s * (d / 2 + 23), r * 0.25, 3, metal);
      for (let i = 0; i < 6; i++) {
        let m = cyl(axle, s * (d / 2 + 17), 3, 3, metal);
        m.position.x = r * 0.62 * Math.cos((i * Math.PI) / 3);
        m.position.z = r * 0.62 * Math.sin((i * Math.PI) / 3);
      }
    }
  }
  hub(shoulder, 73, 154);
  hub(elbow, 58, 130);
  function link(p, l, w) {
    box(p, 0, l / 2, 0, w, l, w, white, 22);
    for (let s of [-1, 1]) {
      box(p, 0, l / 2, (s * w) / 2, w * 0.44, l * 0.54, 5, dark);
      box(p, 0, l * 0.57, s * (w / 2 + 3), 6, l * 0.29, 2, violet);
      for (let i = 0; i < 4; i++)
        box(p, (s * w) / 2, l * 0.39 + 10 * i, 0, 4, 5, w * 0.48, dark);
    }
  }
  link(shoulder, 320, 102);
  link(elbow, 178, 82);
  cyl(elbow, 179, 46, 23, dark);
  cyl(elbow, 191, 44, 6, violet);
  cyl(elbow, 204, 42, 20, metal, 33);
  box(elbow, 0, 222, 0, 92, 24, 49, dark);
  for (let s of [-1, 1]) {
    box(elbow, s * 34, 250, 0, 17, 48, 34, metal);
    box(elbow, s * 26, 273, 0, 30, 14, 30, dark);
  }
  const ring = mesh(end, new T.SphereGeometry(7), violet, 0, 0, 0);
  ring.material.emissive.setHex(violet);
  function draw() {
    renderer.render(world, camera);
  }
  controls.addEventListener("change", draw);
  const observer = new ResizeObserver(() => {
    const w = el.clientWidth,
      h = el.clientHeight,
      scale = Math.max(850 / h, 930 / w);
    Object.assign(camera, {
      left: (-w * scale) / 2,
      right: (w * scale) / 2,
      top: (h * scale) / 2,
      bottom: (-h * scale) / 2,
    });
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    draw();
  });
  observer.observe(el);
  return {
    dispose() {
      observer.disconnect();
      controls.dispose();
      world.traverse((m) => {
        m.geometry?.dispose();
        m.material?.dispose();
      });
      renderer.dispose();
    },
    pose(angles) {
      const [y, a, b] = angles;
      base.rotation.y = rad(y);
      shoulder.rotation.z = -rad(a);
      elbow.rotation.z = -rad(b);
      draw();
    },
    reset() {
      reset();
      draw();
    },
    grid() {
      grid.visible = !grid.visible;
      draw();
    },
    zoom(k) {
      camera.zoom = T.MathUtils.clamp(camera.zoom * k, 0.45, 3);
      camera.updateProjectionMatrix();
      draw();
    },
  };
}
