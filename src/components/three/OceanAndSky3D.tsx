import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer, Sky } from '@react-three/drei';
import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { buildMergedGeometry, type GeometryPart } from '../../utils/geoHelpers';
import { getLeafyCanopyTexture, getOceanWaveNormalMap, getQuayConcreteTextures } from '../../utils/pbrTextures';
import { setWaterReflectedThisFrame } from '../../utils/perfMonitor';
import { usePublicAssetAvailable } from './SmartGLBModel';

class EnvErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <Environment resolution={128} frames={1} environmentIntensity={0.62}>
          <Lightformer intensity={2.4} position={[14, 10, -8]} scale={[22, 10, 1]} color="#fff1d6" />
          <Lightformer intensity={1.1} position={[-12, 8, 10]} scale={[24, 12, 1]} color="#c8d7e4" />
        </Environment>
      );
    }
    return this.props.children;
  }
}

const SHORELINE_FOAM_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Signed distance shoreline foam hugging the Main Stepped Quay, 4th Terminal BMCT Peninsula, & BPCL Jetty
const SHORELINE_FOAM_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float sdBox(vec2 p, vec2 c, vec2 b) {
    vec2 d = abs(p - c) - b;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  }

  void main() {
    vec2 xz = vWorldPos.xz;
    // Main container quay (-30..100, -272..126), 4th Terminal BMCT (-98..-28, 126..232), BPCL Jetty (-56..-30, -268..-226)
    float dMain = sdBox(xz, vec2(35.0, -73.0), vec2(65.0, 199.0));
    float dBmct = sdBox(xz, vec2(-63.0, 179.0), vec2(35.0, 53.0));
    float dBpcl = sdBox(xz, vec2(-43.0, -247.0), vec2(13.0, 21.0));
    float dist = min(dMain, min(dBmct, dBpcl));

    if (dist < -0.5 || dist > 5.5) discard;

    float n = noise(xz * 0.45 + vec2(uTime * 0.22, -uTime * 0.16)) * 0.65
            + noise(xz * 1.15 - vec2(uTime * 0.32, uTime * 0.25)) * 0.35;
    float edge = 1.0 - smoothstep(0.0, 2.6 + n * 2.0, max(0.0, dist));
    float foam = edge * smoothstep(0.26, 0.68, n);
    vec3 col = mix(vec3(0.08, 0.40, 0.56), vec3(0.94, 0.97, 1.0), foam);
    float alpha = clamp(edge * 0.52 + foam * 0.48, 0.0, 0.85);
    gl_FragColor = vec4(col, alpha);
  }
`;

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function ridgeFbm(x: number, y: number): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1.0;
  for (let i = 0; i < 5; i++) {
    const n = noise2(x * freq, y * freq) * 2 - 1;
    const ridge = 1.0 - Math.abs(n);
    sum += ridge * ridge * amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum;
}

function createSahyadriRidgeGeometry(maxHeight: number, seedOffset: number): THREE.BufferGeometry {
  const width = 2000;
  const depth = 340;
  const geo = new THREE.PlaneGeometry(width, depth, 120, 32);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const lowCol = new THREE.Color('#3b4d3b');
  const midCol = new THREE.Color('#5a6368');
  const peakCol = new THREE.Color('#7c90a3');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    const zNorm = (pz + depth / 2) / depth;
    const xNorm = (px + width / 2) / width;
    const envelope = Math.pow(Math.sin(zNorm * Math.PI), 1.3) * Math.pow(Math.sin(Math.min(1, Math.max(0, xNorm)) * Math.PI), 0.35);

    const fbmVal = ridgeFbm(px * 0.0055 + seedOffset, pz * 0.0075 + seedOffset * 1.7);
    const h = Math.max(0, (fbmVal - 0.12) * maxHeight * envelope);
    pos.setY(i, h);

    const hRatio = Math.min(1, h / (maxHeight * 0.68));
    if (hRatio < 0.48) {
      tmpCol.copy(lowCol).lerp(midCol, hRatio / 0.48);
    } else {
      tmpCol.copy(midCol).lerp(peakCol, (hRatio - 0.48) / 0.52);
    }
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Smooth continuous coastal mound for Elephanta Island & Zone 2 Green Zone Hill */
function createSmoothHillGeometry(
  width: number,
  depth: number,
  maxHeight: number,
  seed: number,
  lushGreen = true
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, depth, 42, 42);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const baseCol = new THREE.Color(lushGreen ? '#3a5332' : '#43583c');
  const midCol = new THREE.Color(lushGreen ? '#4d6840' : '#586d4c');
  const topCol = new THREE.Color(lushGreen ? '#637a52' : '#6f7e69');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    const nx = px / (width * 0.5);
    const nz = pz / (depth * 0.5);
    const radial = Math.max(0, 1 - (nx * nx * 0.95 + nz * nz * 0.95));
    const envelope = Math.pow(radial, 1.45);
    const n = noise2(px * 0.032 + seed, pz * 0.032 + seed * 1.4) * 0.65 + noise2(px * 0.07 + seed * 2, pz * 0.07) * 0.35;
    const h = Math.max(0, (0.45 + n * 0.85) * maxHeight * envelope);
    pos.setY(i, h);

    const r = Math.min(1, h / maxHeight);
    if (r < 0.5) tmp.copy(baseCol).lerp(midCol, r * 2);
    else tmp.copy(midCol).lerp(topCol, (r - 0.5) * 2);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Stepped Nhava Sheva Terminal Peninsula shape (no floating square slab) */
function createJnptPeninsulaGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  // Map Shape (X = World X, Y = -World Z after rotateX(-PI/2))
  // Trace clockwise from north-east mangrove headland -> stepped waterfront -> 4th Terminal BMCT -> Uran south
  s.moveTo(195, 360); // North-east inland (Z = -360)
  s.lineTo(-10, 360); // Nhava creek shoreline edge (Z = -360)
  s.lineTo(-18, 285); // North taper above DOCK-06
  s.lineTo(-30, 272); // Step out to DOCK-06..01 main container quay (X=-30, Z=-272..+126)
  s.lineTo(-30, -126); // South end of DOCK-01
  s.lineTo(-98, -126); // Step west into 4th Container Terminal / BMCT reclaimed peninsula!
  s.lineTo(-98, -232); // BMCT deep-water seawall (Z = +126..+232)
  s.lineTo(-22, -232); // South return toward Uran coastal apron
  s.lineTo(-10, -340); // Uran southern coast (Z = +340)
  s.lineTo(195, -340);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, { depth: 3.1, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export function OceanAndSky3D() {
  const hasHdri = usePublicAssetAvailable('/assets/hdri/coastal_daylight.hdr');
  const foamMatRef = useRef<THREE.ShaderMaterial>(null);
  const anchoredHullRef = useRef<THREE.InstancedMesh>(null);
  const anchoredBridgeRef = useRef<THREE.InstancedMesh>(null);
  const hillTreesRef = useRef<THREE.InstancedMesh>(null);

  const waveNormalMap = useMemo(() => getOceanWaveNormalMap(), []);
  const quayConcrete = useMemo(() => getQuayConcreteTextures(false), []);
  const leafyTex = useMemo(() => getLeafyCanopyTexture(), []);
  const sunDirection = useMemo(() => new THREE.Vector3(130, 58, -75).normalize(), []);

  // 8000x8000 Seamless Ocean with crisp 512x512 wave ripples & throttled 256x256 reflection
  const waterObject = useMemo(() => {
    const waterGeo = new THREE.PlaneGeometry(8000, 8000);
    const water = new Water(waterGeo, {
      textureWidth: 256,
      textureHeight: 256,
      waterNormals: waveNormalMap,
      sunDirection,
      sunColor: 0xfff1d6,
      waterColor: 0x0b4c70,
      distortionScale: 2.6,
      fog: true,
    });
    water.rotation.x = -Math.PI / 2;
    water.position.set(-240, -1.6, -60);
    if (water.material.uniforms.size) {
      water.material.uniforms.size.value = 3.4;
    }
    const origOnBeforeRender = water.onBeforeRender;
    let frameSkip = 0;
    water.onBeforeRender = function (renderer, scene, camera, geometry, material, group) {
      if (frameSkip % 3 === 0) {
        setWaterReflectedThisFrame(true);
        origOnBeforeRender.call(this, renderer, scene, camera, geometry, material, group);
      } else {
        setWaterReflectedThisFrame(false);
      }
      frameSkip++;
    };
    return water;
  }, [waveNormalMap, sunDirection]);

  useEffect(() => {
    return () => {
      waterObject.geometry.dispose();
      waterObject.material.dispose();
    };
  }, [waterObject]);

  const foamUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (waterObject.material.uniforms.time) {
      waterObject.material.uniforms.time.value += dt * 0.55;
    }
    if (foamMatRef.current) {
      foamMatRef.current.uniforms.uTime.value += dt;
    }
  });

  const peninsulaGeo = useMemo(() => createJnptPeninsulaGeometry(), []);
  const mergedTerrainGeo = useMemo(() => {
    const nr = createSahyadriRidgeGeometry(96, 4.2);
    const er = createSahyadriRidgeGeometry(78, 11.7);
    const gh = createSmoothHillGeometry(126, 146, 30, 3.1, true);
    const el = createSmoothHillGeometry(195, 290, 42, 8.7, false);
    const g = buildMergedGeometry([
      { geo: nr, pos: [140, -0.5, -450] },
      { geo: er, pos: [410, -0.5, -60], rot: [0, -Math.PI / 2, 0] },
      { geo: gh, pos: [176, -0.2, 82] },
      { geo: el, pos: [-340, -1.8, -140] },
    ]);
    nr.dispose();
    er.dispose();
    gh.dispose();
    el.dispose();
    return g;
  }, []);

  // Winding Nhava Creek + Zone 4B Eco-Park holding ponds (merged estuarine water geometry)
  const creekAndPondsGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-12, 0.08, -320),
      new THREE.Vector3(65, 0.08, -285),
      new THREE.Vector3(145, 0.08, -245),
      new THREE.Vector3(215, 0.08, -275),
      new THREE.Vector3(295, 0.08, -230),
    ]);
    const pts = curve.getPoints(32);
    const parts: GeometryPart[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = a.distanceTo(b) + 4;
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      const ang = Math.atan2(b.x - a.x, b.z - a.z);
      const seg = new THREE.PlaneGeometry(24, len);
      parts.push({ geo: seg, pos: [mid.x, 0.06, mid.z], rot: [-Math.PI / 2, 0, -ang] });
    }
    const pond1 = new THREE.CircleGeometry(18, 20);
    const pond2 = new THREE.CircleGeometry(14, 18);
    parts.push({ geo: pond1, pos: [152, 0.08, -206], rot: [-Math.PI / 2, 0, 0] });
    parts.push({ geo: pond2, pos: [188, 0.08, -236], rot: [-Math.PI / 2, 0, 0] });
    const g = buildMergedGeometry(parts);
    parts.forEach((p) => p.geo.dispose());
    return g;
  }, []);

  // Zone 6: JNPT Township (111 ha) low-rise residential blocks toward Uran (2 merged draws)
  const { townshipWallGeo, townshipRoofGeo } = useMemo(() => {
    const wallParts: GeometryPart[] = [];
    const roofParts: GeometryPart[] = [];
    const bGeo = new THREE.BoxGeometry(10, 5.2, 14);
    const rGeo = new THREE.BoxGeometry(10.6, 0.7, 14.6);
    for (let gx = 0; gx < 5; gx++) {
      for (let gz = 0; gz < 4; gz++) {
        if ((gx + gz) % 3 === 1) continue; // courtyard parks between blocks
        const x = 86 + gx * 19;
        const z = 196 + gz * 22;
        const hScale = 0.8 + ((gx * 3 + gz) % 3) * 0.25;
        wallParts.push({ geo: bGeo, pos: [x, 2.6 * hScale, z], scale: [1, hScale, 1] });
        roofParts.push({ geo: rGeo, pos: [x, 5.2 * hScale + 0.35, z] });
      }
    }
    const walls = buildMergedGeometry(wallParts);
    const roofs = buildMergedGeometry(roofParts);
    bGeo.dispose();
    rGeo.dispose();
    return { townshipWallGeo: walls, townshipRoofGeo: roofs };
  }, []);

  // Single merged distant Mumbai Harbour Bridge silhouette
  const bridgeGeo = useMemo(() => {
    const deck = new THREE.BoxGeometry(175, 1.4, 2.6);
    const pylon = new THREE.BoxGeometry(1.5, 34, 1.3);
    const cross = new THREE.BoxGeometry(1.5, 1.3, 3.6);
    const merged = buildMergedGeometry([
      { geo: deck, pos: [0, 10, 0] },
      { geo: pylon, pos: [-44, 17, -1.2] },
      { geo: pylon, pos: [-44, 17, 1.2] },
      { geo: cross, pos: [-44, 29, 0] },
      { geo: pylon, pos: [44, 17, -1.2] },
      { geo: pylon, pos: [44, 17, 1.2] },
      { geo: cross, pos: [44, 29, 0] },
    ]);
    deck.dispose();
    pylon.dispose();
    cross.dispose();
    return merged;
  }, []);

  // Instanced foliage covering Zone 2 Green Hill, Zone 8 Nhava Creek Mangroves, & Elephanta Island (1 single draw call!)
  const natureFoliageCoords = useMemo(() => {
    const list: { pos: [number, number, number]; scale: number; tint: string }[] = [];
    // Zone 2 Green Zone Hill (X=128..236, Z=22..145)
    for (let i = 0; i < 95; i++) {
      const rx = (hash2(i, 5) - 0.5) * 96;
      const rz = (hash2(i, 17) - 0.5) * 116;
      const distSq = (rx / 60) ** 2 + (rz / 70) ** 2;
      if (distSq > 0.85) continue;
      const env = Math.pow(Math.max(0, 1 - distSq), 1.45);
      const y = 30 * env * 0.68;
      list.push({
        pos: [176 + rx, y + 1.8, 82 + rz],
        scale: 5.5 + hash2(i, 29) * 4.5,
        tint: i % 3 === 0 ? '#37522f' : i % 3 === 1 ? '#47643b' : '#2f4528',
      });
    }
    // Zone 8 Dense Mangroves along Nhava Creek & Eco-Park (X=95..255, Z=-335..-185)
    for (let i = 0; i < 120; i++) {
      const x = 92 + hash2(i, 41) * 165;
      const z = -340 + hash2(i, 53) * 155;
      list.push({
        pos: [x, 1.9, z],
        scale: 4.2 + hash2(i, 61) * 3.8,
        tint: i % 2 === 0 ? '#2b4d37' : '#385d3d',
      });
    }
    // Elephanta Island Canopy (X=-340, Z=-140)
    for (let i = 0; i < 40; i++) {
      const rx = (hash2(i, 71) - 0.5) * 120;
      const rz = (hash2(i, 83) - 0.5) * 200;
      list.push({
        pos: [-340 + rx, 14 + hash2(i, 97) * 14, -140 + rz],
        scale: 11 + hash2(i, 101) * 7,
        tint: '#3b5139',
      });
    }
    return list;
  }, []);

  const anchoredShips = useMemo(
    () => [
      { pos: [-148, -1.5, -180] as [number, number, number], rot: 0.22, scale: 0.95 },
      { pos: [-205, -1.5, -245] as [number, number, number], rot: -0.14, scale: 1.05 },
      { pos: [-125, -1.5, -315] as [number, number, number], rot: 0.35, scale: 0.85 },
      { pos: [-225, -1.5, -80] as [number, number, number], rot: 0.08, scale: 1.0 },
      { pos: [-168, -1.5, 55] as [number, number, number], rot: -0.22, scale: 0.9 },
    ],
    []
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (anchoredHullRef.current && anchoredBridgeRef.current) {
      anchoredShips.forEach((s, i) => {
        dummy.position.set(s.pos[0], s.pos[1] + 1.4 * s.scale, s.pos[2]);
        dummy.rotation.set(0, s.rot, 0);
        dummy.scale.setScalar(s.scale);
        dummy.updateMatrix();
        anchoredHullRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(
          s.pos[0] - Math.sin(s.rot) * 7.5 * s.scale,
          s.pos[1] + 3.6 * s.scale,
          s.pos[2] - Math.cos(s.rot) * 7.5 * s.scale
        );
        dummy.updateMatrix();
        anchoredBridgeRef.current!.setMatrixAt(i, dummy.matrix);
      });
      anchoredHullRef.current.instanceMatrix.needsUpdate = true;
      anchoredBridgeRef.current.instanceMatrix.needsUpdate = true;
      anchoredHullRef.current.matrixAutoUpdate = false;
      anchoredBridgeRef.current.matrixAutoUpdate = false;
    }

    if (hillTreesRef.current) {
      natureFoliageCoords.forEach((item, i) => {
        dummy.position.set(...item.pos);
        dummy.rotation.set(0.18, (i * 0.72) % Math.PI, 0);
        dummy.scale.set(item.scale, item.scale * 0.86, item.scale);
        dummy.updateMatrix();
        hillTreesRef.current!.setMatrixAt(i * 2, dummy.matrix);

        dummy.rotation.set(0.18, ((i * 0.72) % Math.PI) + Math.PI / 2, 0);
        dummy.updateMatrix();
        hillTreesRef.current!.setMatrixAt(i * 2 + 1, dummy.matrix);

        color.set(item.tint);
        hillTreesRef.current!.setColorAt(i * 2, color);
        hillTreesRef.current!.setColorAt(i * 2 + 1, color);
      });
      hillTreesRef.current.instanceMatrix.needsUpdate = true;
      if (hillTreesRef.current.instanceColor) hillTreesRef.current.instanceColor.needsUpdate = true;
      hillTreesRef.current.matrixAutoUpdate = false;
    }
  }, [anchoredShips, natureFoliageCoords]);

  return (
    <group name="Zone1-AuthenticJNPTPeninsulaAndSea">
      <color attach="background" args={['#c4d6e6']} />
      <fogExp2 attach="fog" args={['#c4d6e6', 0.00105]} />

      {hasHdri ? (
        <EnvErrorBoundary>
          <React.Suspense fallback={null}>
            <Environment files="/assets/hdri/coastal_daylight.hdr" background environmentIntensity={0.75} />
          </React.Suspense>
        </EnvErrorBoundary>
      ) : (
        <>
          <Sky sunPosition={[140, 42, -80]} turbidity={5.2} rayleigh={1.55} mieCoefficient={0.006} mieDirectionalG={0.85} />
          <EnvErrorBoundary>
            <React.Suspense fallback={null}>
              <Environment preset="sunset" environmentIntensity={0.62} />
            </React.Suspense>
          </EnvErrorBoundary>
        </>
      )}

      <hemisphereLight args={['#DCE8F5', '#6E6659', 0.72]} />
      <directionalLight
        position={[130, 58, -75]}
        intensity={2.9}
        color="#fff1d6"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.00025}
        shadow-normalBias={0.035}
      >
        <orthographicCamera attach="shadow-camera" args={[-130, 145, 155, -185, 10, 460]} />
      </directionalLight>

      <primitive object={waterObject} />

      {/* Stepped Shoreline Foam around Main Quay, 4th Terminal BMCT Peninsula & BPCL Jetty */}
      <mesh position={[-10, -1.52, -20]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[240, 620]} />
        <shaderMaterial
          ref={foamMatRef}
          vertexShader={SHORELINE_FOAM_VERTEX}
          fragmentShader={SHORELINE_FOAM_FRAGMENT}
          uniforms={foamUniforms}
          transparent
          depthWrite={false}
        />
      </mesh>

      {/* Vast Eastern Hinterland Ground (starts safely east of coastline so zero harbor box) */}
      <mesh position={[1260, -0.35, -60]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[2400, 3200]} />
        <meshStandardMaterial color="#4f5f47" roughness={0.95} />
      </mesh>

      {/* Stepped JNPT Concrete Coastal Peninsula & 4th Terminal BMCT Shape */}
      <mesh geometry={peninsulaGeo} position={[0, -3.1, 0]} receiveShadow>
        <meshStandardMaterial
          map={quayConcrete.map}
          bumpMap={quayConcrete.bumpMap}
          bumpScale={0.03}
          roughnessMap={quayConcrete.roughnessMap}
          roughness={0.88}
        />
      </mesh>

      {/* Zone 2 Green Zone Hill + Elephanta Island + Sahyadri Mountain Ridges (1 merged draw!) */}
      <mesh geometry={mergedTerrainGeo} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.92} flatShading={false} />
      </mesh>

      {/* Zone 8: Nhava Creek Tidal Waterways & Zone 4B Eco-Park Holding Ponds */}
      <mesh geometry={creekAndPondsGeo}>
        <meshStandardMaterial color="#185b70" roughness={0.22} metalness={0.35} />
      </mesh>

      {/* Zone 6: Distant JNPT Township (111 ha toward Uran) */}
      <mesh geometry={townshipWallGeo} receiveShadow>
        <meshStandardMaterial color="#E2DDD3" roughness={0.82} />
      </mesh>
      <mesh geometry={townshipRoofGeo}>
        <meshStandardMaterial color="#B45339" roughness={0.75} />
      </mesh>

      {/* Instanced Crossed Canopy Foliage (Green Hill + Nhava Creek Mangroves + Elephanta Island = 1 draw) */}
      <instancedMesh ref={hillTreesRef} args={[undefined, undefined, natureFoliageCoords.length * 2]}>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial map={leafyTex} alphaTest={0.48} side={THREE.DoubleSide} roughness={0.88} />
      </instancedMesh>

      {/* Instanced Distant Anchored Cargo Ships in Mumbai Harbour Channel */}
      <instancedMesh ref={anchoredHullRef} args={[undefined, undefined, anchoredShips.length]}>
        <boxGeometry args={[4.4, 2.2, 22]} />
        <meshStandardMaterial color="#1F2937" roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={anchoredBridgeRef} args={[undefined, undefined, anchoredShips.length]}>
        <boxGeometry args={[3.4, 2.8, 3.6]} />
        <meshStandardMaterial color="#E2E8F0" roughness={0.5} />
      </instancedMesh>

      {/* Distant Harbour Crossing Silhouette */}
      <mesh geometry={bridgeGeo} position={[-145, 0, -470]} rotation={[0, 0.14, 0]}>
        <meshStandardMaterial color="#9BB2C8" roughness={0.9} />
      </mesh>
    </group>
  );
}
