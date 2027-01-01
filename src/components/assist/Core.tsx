"use client";
import { useEffect, useRef } from "react";
import * as T from "three";
import type { Stage } from "@/lib/assist/session";
import { Mark } from "../Brand";
const modes = {
  Idle: [0x719aff, 0.15, 0.035],
  Listening: [0x23f6d3, 0.48, 0.085],
  Thinking: [0xb698ff, 1.3, 0.07],
  Speaking: [0x50d7ff, 0.65, 0.135],
};
export default function Core({ stage }: { stage: Stage }) {
  const host = useRef<HTMLDivElement>(null);
  const current = useRef(stage);
  useEffect(() => {
    current.current = stage;
  }, [stage]);
  useEffect(() => {
    const el = host.current!;
    let gl: T.WebGLRenderer;
    try {
      gl = new T.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      });
    } catch {
      return;
    }
    gl.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.prepend(gl.domElement);
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(37, 1, 0.1, 20);
    camera.position.z = 5.5;
    const cloud = new T.BufferGeometry();
    const points: number[] = [];
    for (let row = 1; row < 92; row++) {
      const latitude = (Math.PI * row) / 92;
      const radius = Math.sin(latitude);
      const count = Math.ceil(226 * radius);
      for (let i = 0; i < count; i++) {
        const a = ((i + row * 0.16) / count) * Math.PI * 2;
        points.push(
          radius * Math.cos(a),
          Math.cos(latitude),
          radius * Math.sin(a),
        );
      }
    }
    cloud.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    const uniforms = {
      time: { value: 0 },
      energy: { value: 0.035 },
      color: { value: new T.Color(0x719aff) },
      scale: { value: 1 },
    };
    const material = new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      uniforms,
      vertexShader: `
 uniform float time,energy,scale;
 varying float light;
 void main(){
 vec3 p=position;
 float wave=sin(p.y*11.+time*3.+sin(p.x*5.+time)*1.4)+.55*sin(p.z*15.-time*4.+p.y*6.);
 float bands=sin(p.y*18.+p.x*4.+time*2.);
 p*=1.+energy*wave+.035*bands;
 vec4 world=modelViewMatrix*vec4(p,1.);
 float facing=(world.z+5.5);
 light=.22+.6*smoothstep(-.25,.65,facing)+.2*bands;
 gl_PointSize=scale*(1.4+light+wave*.3);
 gl_Position=projectionMatrix*world;
 }`,
      fragmentShader: `
 uniform vec3 color;varying float light;
 void main(){
 float alpha=1.-smoothstep(.12,.5,length(gl_PointCoord-.5));
 gl_FragColor=vec4(mix(color,vec3(.75,1.,1.),max(0.,light-.48)),alpha*max(.04,light*.85));
 }`,
    });
    const sphere = new T.Points(cloud, material);
    sphere.rotation.z = -0.35;
    scene.add(sphere);
    const ringGeometry = new T.TorusGeometry(1.34, 0.003, 6, 192);
    const orbits = Array.from({ length: 3 }, (_, i) => {
      const ring = new T.Mesh(
        ringGeometry,
        new T.MeshBasicMaterial({
          transparent: true,
          opacity: 0.42,
          color: 0x8fcaff,
        }),
      );
      ring.rotation.x = 1.07 + i * 0.4;
      ring.rotation.y = 0.23 + i * 0.42;
      ring.scale.setScalar(1 + i * 0.054);
      scene.add(ring);
      return ring;
    });
    const color = new T.Color();
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    let last = 0,
      frame = 0,
      previous: Stage | undefined;
    function draw(now: number) {
      frame = requestAnimationFrame(draw);
      const reduced =
        media.matches || document.documentElement.dataset.motion === "reduce";
      if (
        document.hidden ||
        now - last < 32 ||
        (reduced && previous === current.current)
      )
        return;
      const delta = Math.min(0.06, (now - last) / 1000);
      last = now;
      previous = current.current;
      const [tint, speed, amount] = modes[previous];
      color.setHex(tint);
      uniforms.color.value.lerp(color, reduced ? 1 : 0.12);
      if (!reduced) {
        uniforms.time.value += delta * speed;
        sphere.rotation.y += speed * delta * 0.7;
      }
      uniforms.energy.value +=
        (amount - uniforms.energy.value) * (reduced ? 1 : 0.1);
      orbits.forEach((ring, i) => {
        ring.rotation.z = uniforms.time.value;
        ring.rotation.y =
          0.15 + i * 0.42 + 0.32 * Math.sin(uniforms.time.value + i);
        ring.material.color.copy(uniforms.color.value);
      });
      gl.render(scene, camera);
    }
    const resize = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      uniforms.scale.value = gl.getPixelRatio() * Math.max(0.65, h / 350);
      gl.setSize(w, h);
      previous = undefined;
    });
    resize.observe(el);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      cloud.dispose();
      material.dispose();
      ringGeometry.dispose();
      orbits.forEach((o) => o.material.dispose());
      gl.dispose();
      gl.domElement.remove();
    };
  }, []);
  return (
    <div className="as-core" aria-hidden="true" ref={host}>
      <Mark />
    </div>
  );
}
