/* Three.js graphics. Every pose comes from the frame number (never from a clock), so the preview and
   the export draw exactly the same picture. */
import React, { useMemo } from "react";
import { ThreeCanvas } from "@remotion/three";
import { random, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { Center, Kicker, P } from "./common";
import { EASE, SHADOW, alpha, col, countText, fit, tone, useCount } from "./theme";
import { parsePlaces, spherePoints } from "./geo";

const CYCLE = ["primary", "highlight", "accent", "peri", "muted"];

/* the 3D layer is always the 1080 x 1920 graphics stage; other video sizes scale that stage as a whole */
const Stage: React.FC<{ children: React.ReactNode; z?: number; filter?: string }> = ({ children, z = 12, filter }) => (
  <ThreeCanvas width={1080} height={1920} camera={{ position: [0, 0, z], fov: 45 }} style={{ position: "absolute", inset: 0, filter }}>
    <ambientLight intensity={1.3} />
    <directionalLight position={[4, 6, 8]} intensity={2.2} />
    <directionalLight position={[-6, -2, 3]} intensity={0.6} />
    {children}
  </ThreeCanvas>
);

export const Bars3D: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const data = (Array.isArray(o.props.items) ? o.props.items : []).slice(0, 6);
  const max = Math.max(1e-9, ...data.map((d: any) => Math.abs(Number(d.value) || 0)));
  const step = Math.min(1.35, 4.8 / Math.max(1, data.length));
  const wide = Math.round(data.length * step * 178); // 178 px per world unit at this camera
  const turn = -0.32 + Math.min(1, f / 150) * 0.24;
  return (
    <>
      <Stage z={13}>
        <group position={[0, -1.3, 0]} rotation={[0.12, turn, 0]}>
          {data.map((d: any, i: number) => {
            const t = EASE(Math.min(1, Math.max(0, (f - 6 - i * 6) / 30)));
            const h = Math.max(0.1, (Math.abs(Number(d.value) || 0) / max) * 3 * t);
            return (
              <mesh key={i} position={[(i - (data.length - 1) / 2) * step, h / 2, 0]}>
                <boxGeometry args={[step * 0.66, h, step * 0.66]} />
                <meshStandardMaterial color={tone(project, d.color || o.props.color, CYCLE[i % CYCLE.length])} roughness={0.45} metalness={0.15} />
              </mesh>
            );
          })}
          <mesh position={[0, -0.08, 0]}>
            <boxGeometry args={[data.length * step + 0.6, 0.12, step + 0.5]} />
            <meshStandardMaterial color={col(project, "panel")} />
          </mesh>
        </group>
      </Stage>
      <div style={{ position: "absolute", left: (1080 - wide) / 2, width: wide, top: 1250, display: "flex", justifyContent: "space-around", textShadow: SHADOW }}>
        {data.map((d: any, i: number) => (
          <div key={i} style={{ textAlign: "center", minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: data.length > 4 ? 28 : 44, fontWeight: 700, color: tone(project, d.color || o.props.color, CYCLE[i % CYCLE.length]) }}>{d.display || `${d.value}${o.props.unit || ""}`}</div>
            <div style={{ fontSize: data.length > 4 ? 22 : 28, color: col(project, "text") }}>{d.label}</div>
          </div>
        ))}
      </div>
    </>
  );
};

const onSphere = (lat: number, lon: number, r: number) =>
  new THREE.Vector3(r * Math.cos(lat) * Math.sin(lon), r * Math.sin(lat), r * Math.cos(lat) * Math.cos(lon));
const RAD = Math.PI / 180;
const FOCAL = 960 / Math.tan((45 * RAD) / 2); // pixels per world unit at distance 1 for the 1920 px tall stage

const ATMOS_VERT = "varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const ATMOS_FRAG = "uniform vec3 uColor; uniform float uI; varying vec3 vN; void main(){ float i = pow(max(0.0, 0.7 - dot(vN, vec3(0.0, 0.0, 1.0))), 3.5); gl_FragColor = vec4(uColor, 1.0) * i * uI; }";

/* the globe: real continents, places you name, arcs between them, an atmosphere, and glow and blur you can set */
export const Globe3D: React.FC<P> = ({ o, project, frames }) => {
  const f = useCurrentFrame();
  const p = useCount(8, 1.4);
  const pr = o.props;
  const look = String(pr.style || "dots");
  const places = useMemo(() => parsePlaces(pr.focus), [pr.focus]);
  const size = Math.max(0.5, Math.min(1.7, Number(pr.size) || 1));
  const glow = Math.max(0, Math.min(60, pr.glow === undefined || pr.glow === "" ? 14 : Number(pr.glow) || 0));
  const haze = Math.max(0, Math.min(24, Number(pr.blur) || 0));
  const atmos = Math.max(0, Math.min(2, pr.atmosphere === undefined || pr.atmosphere === "" ? 0.7 : Number(pr.atmosphere) || 0));
  const spinDeg = pr.spin === undefined || pr.spin === "" ? 10 : Number(pr.spin) || 0;
  const tiltDeg = pr.tilt === undefined || pr.tilt === "" ? 14 : Number(pr.tilt) || 0;
  const nArcs = Math.max(0, Math.min(12, Math.round(pr.arcs === undefined || pr.arcs === "" ? (places.length > 1 ? places.length - 1 : 5) : Number(pr.arcs) || 0)));
  const accent = tone(project, pr.color, "highlight");
  const landColour = look === "night" ? accent : col(project, "text");
  const seaColour = look === "solid" ? "#16345f" : look === "night" ? "#05070f" : col(project, "panel");
  const t = f / 30;

  const land = useMemo(() => {
    const pts = spherePoints(look === "night" ? 6000 : 7600, true);
    const out = new Float32Array(pts.length * 3);
    pts.forEach(([la, lo], i) => { const v = onSphere(la * RAD, lo * RAD, 3); out.set([v.x, v.y, v.z], i * 3); });
    return out;
  }, [look]);
  const lines = useMemo(() => {
    if (look !== "wire") return null;
    const v: number[] = [];
    for (let la = -60; la <= 60; la += 30) for (let lo = -180; lo < 180; lo += 6) { const a = onSphere(la * RAD, lo * RAD, 3), b = onSphere(la * RAD, (lo + 6) * RAD, 3); v.push(a.x, a.y, a.z, b.x, b.y, b.z); }
    for (let lo = -180; lo < 180; lo += 30) for (let la = -84; la < 84; la += 6) { const a = onSphere(la * RAD, lo * RAD, 3), b = onSphere((la + 6) * RAD, lo * RAD, 3); v.push(a.x, a.y, a.z, b.x, b.y, b.z); }
    return new Float32Array(v);
  }, [look]);

  // the places and the arcs between them (the first place is the hub when there are more arcs than gaps)
  const pins = useMemo(() => places.map((pl) => ({ ...pl, v: onSphere(pl.lat * RAD, pl.lon * RAD, 3) })), [places]);
  const arcs = useMemo(() => {
    const pairs: [THREE.Vector3, THREE.Vector3][] = [];
    if (pins.length > 1) for (let i = 0; i < nArcs; i++) pairs.push(pins.length - 1 > i && nArcs <= pins.length - 1 ? [pins[i].v, pins[i + 1].v] : [pins[0].v, pins[1 + (i % (pins.length - 1))].v]);
    else for (let i = 0; i < nArcs; i++) pairs.push([onSphere((random(`la${i}`) - 0.5) * 2, random(`lo${i}`) * 6.28, 3), onSphere((random(`lb${i}`) - 0.5) * 2, random(`lp${i}`) * 6.28, 3)]);
    return pairs.map(([a, b]) => {
      const ang = a.angleTo(b), mid = a.clone().add(b).multiplyScalar(0.5).normalize().multiplyScalar(3 + 0.5 + ang * 0.75);
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      return { curve, geo: new THREE.TubeGeometry(curve, 56, 0.026, 6) };
    });
  }, [pins, nArcs]);

  // face the places you named, then keep turning slowly
  const centre = useMemo(() => {
    if (!places.length) return { lat: 12, lon: 70 };
    const v = places.reduce((a, pl) => a.add(onSphere(pl.lat * RAD, pl.lon * RAD, 1)), new THREE.Vector3()).normalize();
    return { lat: Math.asin(v.y) / RAD, lon: Math.atan2(v.x, v.z) / RAD };
  }, [places]);
  const spinNow = (places.length > 1 ? 0.25 : 1) * spinDeg * t;
  const ry = -(centre.lon - 14) * RAD + spinNow * RAD * (places.length ? 0.6 : 1), rx = (centre.lat * 0.55 + tiltDeg) * RAD;
  const scale = (0.62 + EASE(Math.min(1, f / 22)) * 0.06) * size;
  const y0 = 0.95;

  const euler = new THREE.Euler(rx, ry, 0, "XYZ");
  const labels = pr.labels === "no" ? [] : pins.filter((pl) => pl.name).map((pl) => {
    const w = pl.v.clone().applyEuler(euler).multiplyScalar(scale);
    const depth = 13 - w.z;
    return { name: pl.name, x: 540 + (w.x * FOCAL) / depth, y: 960 - ((w.y + y0) * FOCAL) / depth, vis: Math.max(0, Math.min(1, (w.z / (3 * scale) - 0.15) * 4)) };
  });
  const cssGlow = glow ? `drop-shadow(0 0 ${glow}px ${accent})` : "";
  const filter = [cssGlow, haze ? `blur(${haze}px)` : ""].filter(Boolean).join(" ") || undefined;
  const ring = (k: number) => 0.35 + ((t * 0.7 + k * 0.33) % 1) * 1.4;
  return (
    <>
      <Stage z={13} filter={filter}>
        <group position={[0, y0, 0]} rotation={[rx, ry, 0, "XYZ"]} scale={scale}>
          <mesh>
            <sphereGeometry args={[2.94, 56, 56]} />
            <meshStandardMaterial color={seaColour} roughness={look === "solid" ? 0.55 : 0.92} metalness={look === "solid" ? 0.2 : 0} transparent opacity={look === "wire" ? 0.55 : 0.94} />
          </mesh>
          {lines && <lineSegments><bufferGeometry><bufferAttribute attach="attributes-position" args={[lines, 3]} /></bufferGeometry><lineBasicMaterial color={landColour} transparent opacity={0.28} /></lineSegments>}
          <points>
            <bufferGeometry><bufferAttribute attach="attributes-position" args={[land, 3]} /></bufferGeometry>
            <pointsMaterial size={look === "night" ? 0.05 : 0.062} color={look === "solid" ? tone(project, pr.landColor, "primary") : landColour} transparent opacity={look === "night" ? 0.85 : 0.95} />
          </points>
          {arcs.map((a, i) => {
            const total = a.geo.index ? a.geo.index.count : 0;
            const k = Math.min(1, Math.max(0, (f - 14 - i * 8) / 28));
            a.geo.setDrawRange(0, Math.floor((total * k) / 3) * 3);
            const head = a.curve.getPoint(Math.min(1, ((t * 0.5 + i * 0.21) % 1)));
            return (
              <group key={i}>
                <mesh geometry={a.geo}><meshBasicMaterial color={i % 2 ? col(project, "accent") : accent} /></mesh>
                {k >= 1 && <mesh position={head}><sphereGeometry args={[0.07, 12, 12]} /><meshBasicMaterial color="#ffffff" /></mesh>}
              </group>
            );
          })}
          {pins.map((pl, i) => (
            <group key={i} position={pl.v.clone().multiplyScalar(1.004)} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), pl.v.clone().normalize())}>
              <mesh><sphereGeometry args={[0.1, 14, 14]} /><meshBasicMaterial color={accent} /></mesh>
              {[0, 1].map((k) => <mesh key={k} scale={ring(k + i * 0.3)}><ringGeometry args={[0.16, 0.2, 32]} /><meshBasicMaterial color={accent} transparent opacity={Math.max(0, 1 - ring(k + i * 0.3) / 1.75)} side={THREE.DoubleSide} /></mesh>)}
            </group>
          ))}
        </group>
        {atmos > 0 && (
          <mesh position={[0, y0, 0]} scale={scale * 1.1}>
            <sphereGeometry args={[3, 48, 48]} />
            <shaderMaterial vertexShader={ATMOS_VERT} fragmentShader={ATMOS_FRAG} uniforms={{ uColor: { value: new THREE.Color(tone(project, pr.atmosphereColor, "peri")) }, uI: { value: atmos * 1.15 } }} side={THREE.BackSide} blending={THREE.AdditiveBlending} transparent depthWrite={false} />
          </mesh>
        )}
      </Stage>
      {labels.map((l, i) => l.vis > 0.02 && (
        <div key={i} style={{ position: "absolute", left: l.x, top: l.y - 62, transform: "translateX(-50%)", opacity: l.vis * Math.min(1, p * 2), fontSize: 30, fontWeight: 600, color: col(project, "text"), textShadow: SHADOW, whiteSpace: "nowrap", background: alpha(col(project, "bg"), 0.55), padding: "2px 14px", borderRadius: 999 }}>{l.name}</div>
      ))}
      <Kicker project={project} top={350}>{pr.kicker}</Kicker>
      <Center top={1120}>
        {pr.value ? <div style={{ fontSize: fit(pr.value, 130), fontWeight: 700, color: col(project, "highlight") }}>{countText(pr.value, p)}</div> : null}
        <div style={{ fontSize: 42, color: col(project, "text") }}>{pr.label}</div>
      </Center>
    </>
  );
};

export const Coins3D: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const p = useCount(10, 1.4);
  const gold = col(project, "highlight");
  return (
    <>
      <Stage>
        {Array.from({ length: 46 }, (_, i) => {
          const a = random(`cx${i}`), b = random(`cy${i}`), c = random(`cz${i}`);
          const y = 9 - ((f * (0.1 + c * 0.09) + b * 20) % 18);
          return (
            <mesh key={i} position={[(a - 0.5) * 8, y, -2 - c * 5]} rotation={[f * 0.05 * (a + 0.4) + b * 6, f * 0.03 + c * 6, a * 3]}>
              <cylinderGeometry args={[0.46, 0.46, 0.09, 36]} />
              <meshStandardMaterial color={gold} metalness={0.65} roughness={0.32} />
            </mesh>
          );
        })}
      </Stage>
      <Kicker project={project} top={520}>{o.props.kicker}</Kicker>
      <Center top={720}>
        <div style={{ fontSize: fit(o.props.value, 230), fontWeight: 700, color: col(project, "text"), whiteSpace: "nowrap" }}>{countText(o.props.value, p)}</div>
        <div style={{ marginTop: 24, fontSize: 42, color: col(project, "text") }}>{o.props.label}</div>
      </Center>
    </>
  );
};

export const Tunnel3D: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const color = tone(project, o.props.color, "highlight");
  return (
    <Stage z={6}>
      {Array.from({ length: 18 }, (_, i) => {
        const z = ((i * 2 + f * 0.12) % 36) - 31;
        return (
          <mesh key={i} position={[0, 0, z]} rotation={[0, 0, f * 0.006 + i * 0.2]}>
            <torusGeometry args={[3.6, 0.028, 8, 6]} />
            <meshBasicMaterial color={color} transparent opacity={Math.max(0, Math.min(0.75, (z + 31) / 36))} />
          </mesh>
        );
      })}
    </Stage>
  );
};

export const Particles3D: React.FC<P> = ({ o, project }) => {
  const f = useCurrentFrame();
  const cols = 34, deep = 46;
  const positions = new Float32Array(cols * deep * 3);
  for (let x = 0; x < cols; x++) {
    for (let z = 0; z < deep; z++) {
      positions.set([(x - cols / 2) * 0.42, -4.4 + Math.sin(x * 0.42 + f * 0.07) * 0.42 + Math.cos(z * 0.35 + f * 0.05) * 0.42, 4 - z * 0.5], (x * deep + z) * 3);
    }
  }
  return (
    <Stage z={11}>
      <points key={f}>
        <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions, 3]} /></bufferGeometry>
        <pointsMaterial size={0.085} color={tone(project, o.props.color, "primary")} />
      </points>
    </Stage>
  );
};
