/* Three.js graphics. Every pose comes from the frame number (never from a clock), so the preview and
   the export draw exactly the same picture. */
import React, { useMemo } from "react";
import { ThreeCanvas } from "@remotion/three";
import { random, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { Center, Kicker, P } from "./common";
import { EASE, SHADOW, col, countText, fit, tone, useCount } from "./theme";

const CYCLE = ["primary", "highlight", "accent", "peri", "muted"];

const Stage: React.FC<{ children: React.ReactNode; z?: number }> = ({ children, z = 12 }) => {
  const { width, height } = useVideoConfig();
  return (
    <ThreeCanvas width={width} height={height} camera={{ position: [0, 0, z], fov: 45 }} style={{ position: "absolute", inset: 0 }}>
      <ambientLight intensity={1.3} />
      <directionalLight position={[4, 6, 8]} intensity={2.2} />
      <directionalLight position={[-6, -2, 3]} intensity={0.6} />
      {children}
    </ThreeCanvas>
  );
};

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

export const Globe3D: React.FC<P> = ({ o, project, frames }) => {
  const f = useCurrentFrame();
  const p = useCount(8, 1.4);
  const dots = useMemo(() => {
    const n = 1400, out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963;
      out.set([Math.cos(a) * r * 3, y * 3, Math.sin(a) * r * 3], i * 3);
    }
    return out;
  }, []);
  const arcs = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const a = onSphere((random(`la${i}`) - 0.5) * 2, random(`lo${i}`) * 6.28, 3);
    const b = onSphere((random(`lb${i}`) - 0.5) * 2, random(`lp${i}`) * 6.28, 3);
    const mid = a.clone().add(b).multiplyScalar(0.5).normalize().multiplyScalar(4.1);
    return new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 48, 0.028, 6);
  }), []);
  const inPop = EASE(Math.min(1, f / 22));
  return (
    <>
      <Stage z={13}>
        <group position={[0, 0.95, 0]} rotation={[0.35, (f / Math.max(60, frames)) * 2.4, 0]} scale={0.48 + inPop * 0.12}>
          <mesh>
            <sphereGeometry args={[2.94, 48, 48]} />
            <meshStandardMaterial color={col(project, "panel")} roughness={0.9} transparent opacity={0.92} />
          </mesh>
          <points>
            <bufferGeometry><bufferAttribute attach="attributes-position" args={[dots, 3]} /></bufferGeometry>
            <pointsMaterial size={0.055} color={col(project, "text")} />
          </points>
          {arcs.map((g, i) => {
            const total = g.index ? g.index.count : 0;
            const t = Math.min(1, Math.max(0, (f - 14 - i * 7) / 26));
            g.setDrawRange(0, Math.floor((total * t) / 3) * 3);
            return <mesh key={i} geometry={g}><meshBasicMaterial color={col(project, i % 2 ? "accent" : "highlight")} /></mesh>;
          })}
        </group>
      </Stage>
      <Kicker project={project} top={350}>{o.props.kicker}</Kicker>
      <Center top={1120}>
        {o.props.value ? <div style={{ fontSize: fit(o.props.value, 130), fontWeight: 700, color: col(project, "highlight") }}>{countText(o.props.value, p)}</div> : null}
        <div style={{ fontSize: 42, color: col(project, "text") }}>{o.props.label}</div>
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
