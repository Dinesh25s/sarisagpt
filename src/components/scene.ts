import * as T from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { half } from "./Brand";

export function mount(host: HTMLElement) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) return;
  const renderer = new T.WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(35, 1, 1, 3000);
  camera.position.z = 1250;
  const shape = new SVGLoader()
    .parse(
      '<svg xmlns="http://www.w3.org/2000/svg"><path d="' + half + '"/></svg>',
    )
    .paths[0].toShapes()[0];
  const geometry = new T.ExtrudeGeometry(shape, {
    depth: 31,
    curveSegments: 48,
    bevelSegments: 8,
    bevelThickness: 5,
    bevelSize: 4,
  });
  geometry.translate(-129, -173, -15.5);
  geometry.rotateX(Math.PI);
  const front = new T.MeshStandardMaterial({
    color: 0xc2e7ff,
    metalness: 0.42,
    roughness: 0.32,
  });
  const edge = new T.MeshStandardMaterial({
    color: 0x418cff,
    metalness: 0.65,
    roughness: 0.24,
  });
  const top = new T.Mesh(geometry, [front, edge]);
  const bottom = top.clone();
  bottom.rotation.z = Math.PI;
  const assembly = new T.Group();
  assembly.add(top, bottom);
  scene.add(assembly, new T.AmbientLight(0x9cbaff, 1.25));
  function light(
    color: number,
    intensity: number,
    x: number,
    y: number,
    z: number,
  ) {
    const l = new T.DirectionalLight(color, intensity);
    l.position.set(x, y, z);
    scene.add(l);
  }
  light(0xffffff, 3, -2, 4, 3);
  light(0x759aff, 4, 3, -3, 1);
  light(0x47ffff, 6, -3, 0, -1);
  const highlight = new T.PointLight(0xcafaff, 145000);
  highlight.position.set(-95, 180, 140);
  scene.add(highlight);
  const observer = new ResizeObserver(() =>
    renderer.setSize(host.clientWidth, host.clientWidth, false),
  );
  observer.observe(host);
  let frame = 0;
  const start = performance.now();
  function animate() {
    const t = (performance.now() - start) / 1000;
    const intro = Math.pow(Math.max(0, 1 - t / 1.2), 3);
    assembly.rotation.y = -0.27 + 0.2 * Math.sin(t * 0.7) + intro * 1.3;
    highlight.position.x = -100 + 90 * Math.sin(t * 0.55);
    assembly.rotation.x = 0.12 * Math.cos(t * 0.9);
    top.position.y = 45 * intro + 4 * Math.sin(t * 1.25);
    bottom.position.y = -top.position.y;
    renderer.render(scene, camera);
    frame = requestAnimationFrame(animate);
  }
  function pause() {
    cancelAnimationFrame(frame);
    if (!document.hidden) animate();
  }
  function lost() {
    document.removeEventListener("visibilitychange", pause);
    cancelAnimationFrame(frame);
    canvas.remove();
  }
  canvas.addEventListener("webglcontextlost", lost);
  document.addEventListener("visibilitychange", pause);
  host.append(canvas);
  pause();
  return () => {
    document.removeEventListener("visibilitychange", pause);
    canvas.removeEventListener("webglcontextlost", lost);
    cancelAnimationFrame(frame);
    observer.disconnect();
    geometry.dispose();
    front.dispose();
    edge.dispose();
    renderer.dispose();
    canvas.remove();
  };
}
