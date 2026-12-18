import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../store/usePortStore';
import { WEATHER_PRESETS } from '../../simulation/weatherConfig';
import { NO_OP_RAYCAST } from './sharedAssets';

const SKY_DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_DOME_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  varying vec3 vDir;
  void main() {
    float h = clamp(vDir.y, 0.0, 1.0);
    vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
    sky = mix(sky, uZenith, smoothstep(0.18, 0.85, h));
    float sunCos = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
    float halo = pow(sunCos, 16.0) * 0.26;
    float disc = smoothstep(0.9993, 0.99985, sunCos) * 1.4;
    sky += uSunColor * (halo + disc);
    gl_FragColor = vec4(sky, 1.0);
  }
`;

const BIRD_VERT = /* glsl */ `
  uniform float uTime;
  attribute float aPhase;
  varying float vWing;

  void main() {
    vec3 pos = position;
    float wingSpan = abs(pos.x);
    vWing = wingSpan;
    // Smooth natural coastal gull wingbeat animated directly on GPU
    float flap = sin(uTime * 7.8 + aPhase) * 0.42 * smoothstep(0.08, 0.72, wingSpan);
    pos.y += flap;
    vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BIRD_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vWing;
  void main() {
    vec3 tipShade = mix(uColor, uColor * 0.65, smoothstep(0.45, 0.75, vWing));
    gl_FragColor = vec4(tipShade, 1.0);
  }
`;

function createCloudPuffTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
  grad.addColorStop(0.45, 'rgba(255, 253, 248, 0.62)');
  grad.addColorStop(0.75, 'rgba(240, 246, 255, 0.22)');
  grad.addColorStop(1.0, 'rgba(240, 246, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _bObj = new THREE.Object3D();
const _cObj = new THREE.Object3D();

export function AtmosphereAndWildlife3D({ nightMode }: { nightMode: boolean }) {
  // 1. Gull Silhouette Geometry (~1.5m coastal gull wingspan with mid-wing elbow segments)
  const { birdGeo, birdCount, birdSpecs } = useMemo(() => {
    const positions = new Float32Array([
      // Body keel
      0, 0.04, 0.36, -0.09, 0.02, -0.18, 0.09, 0.02, -0.18,
      // Left inner + outer wing
      -0.06, 0.02, 0.16, -0.38, 0.08, 0.05, -0.06, 0.02, -0.12,
      -0.38, 0.08, 0.05, -0.74, 0.0, -0.20, -0.06, 0.02, -0.12,
      // Right inner + outer wing
      0.06, 0.02, 0.16, 0.06, 0.02, -0.12, 0.38, 0.08, 0.05,
      0.38, 0.08, 0.05, 0.06, 0.02, -0.12, 0.74, 0.0, -0.20,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.computeVertexNormals();

    // 5 widely separated small flocks of only 2–3 coastal gulls gliding on gentle sweeping paths (zero circular clumping)
    const flocks = [
      { cx: -115, cy: 36, cz: -145, rx: 48, rz: 95, count: 3, speed: 0.042 },
      { cx: -102, cy: 42, cz: 105, rx: 52, rz: 110, count: 3, speed: -0.036 },
      { cx: 135, cy: 48, cz: -118, rx: 70, rz: 36, count: 2, speed: 0.038 },
      { cx: -165, cy: 44, cz: -18, rx: 40, rz: 105, count: 3, speed: -0.032 },
      { cx: -45, cy: 34, cz: 195, rx: 64, rz: 45, count: 2, speed: 0.045 },
    ];
    const totalBirds = flocks.reduce((acc, fl) => acc + fl.count, 0);
    const specs: {
      cx: number;
      cy: number;
      cz: number;
      rx: number;
      rz: number;
      speed: number;
      offset: number;
      scale: number;
      bobAmp: number;
    }[] = [];
    const phases = new Float32Array(totalBirds);
    let idx = 0;

    flocks.forEach((fl, fIdx) => {
      for (let i = 0; i < fl.count; i++) {
        phases[idx] = i * 1.15 + fIdx * 2.4;
        specs.push({
          cx: fl.cx + (i - 1) * 3.8,
          cy: fl.cy + (i % 2 === 0 ? 1.1 : -0.9),
          cz: fl.cz + (i - 1) * 4.6,
          rx: fl.rx,
          rz: fl.rz,
          speed: fl.speed,
          offset: fIdx * 1.3 + i * 0.09,
          scale: 0.95 + (i % 2) * 0.14,
          bobAmp: 0.45 + (i % 2) * 0.25,
        });
        idx += 1;
      }
    });

    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    return { birdGeo: geo, birdCount: specs.length, birdSpecs: specs };
  }, []);

  const birdShader = useMemo(
    () => ({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#f8fafc') },
      },
      vertexShader: BIRD_VERT,
      fragmentShader: BIRD_FRAG,
      side: THREE.DoubleSide,
    }),
    []
  );

  // 2. Soft Layered Drifting Coastal Clouds (18 clusters x 4 overlapping puffs = 72 puffs in 1 InstancedMesh)
  const cloudTex = useMemo(() => createCloudPuffTexture(), []);
  const cloudPuffs = useMemo(() => {
    const puffs: { baseX: number; baseY: number; baseZ: number; sx: number; sy: number; speed: number }[] = [];
    for (let c = 0; c < 18; c++) {
      const cx = -320 + ((c * 193) % 860);
      const cy = 225 + (c % 4) * 24;
      const cz = -420 + ((c * 241) % 820);
      const speed = 1.6 + (c % 3) * 0.55;
      for (let p = 0; p < 4; p++) {
        puffs.push({
          baseX: cx + (p - 1.5) * 22,
          baseY: cy + (p % 2) * 8,
          baseZ: cz + ((p * 17) % 24) - 10,
          sx: 68 + (p % 3) * 24,
          sy: 32 + (p % 2) * 12,
          speed,
        });
      }
    }
    return puffs;
  }, []);

  // 3. Subtle Coastal Night Starfield Dome
  const starsGeo = useMemo(() => {
    const count = 420;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = ((i * 137.5) % 360) * (Math.PI / 180);
      const phi = 0.08 + ((i * 0.6180339) % 0.72) * (Math.PI * 0.5);
      const r = 1350;
      pos[i * 3] = Math.cos(phi) * Math.cos(theta) * r;
      pos[i * 3 + 1] = Math.sin(phi) * r;
      pos[i * 3 + 2] = Math.cos(phi) * Math.sin(theta) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  const skyUniforms = useMemo(
    () => ({
      uZenith: { value: new THREE.Color('#1e62b5') },
      uMid: { value: new THREE.Color('#64a5e4') },
      uHorizon: { value: new THREE.Color('#d8e8f5') },
      uSunDir: { value: new THREE.Vector3(140, 82, -85).normalize() },
      uSunColor: { value: new THREE.Color('#fff4d8') },
    }),
    []
  );
  const skyMatRef = useRef<THREE.ShaderMaterial>(null);

  const birdRef = useRef<THREE.InstancedMesh>(null);
  const cloudRef = useRef<THREE.InstancedMesh>(null);
  const birdMatRef = useRef<THREE.ShaderMaterial>(null);
  const cloudMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const starsRef = useRef<THREE.Points>(null);
  const simTimeRef = useRef(0);
  const cloudDriftRef = useRef(0);

  const skyTargets = useMemo(
    () => ({
      zenith: new THREE.Color(),
      mid: new THREE.Color(),
      horizon: new THREE.Color(),
      sun: new THREE.Color(),
      cloudDry: new THREE.Color(),
      cloudStorm: new THREE.Color('#475569'),
    }),
    []
  );

  useLayoutEffect(() => {
    if (birdMatRef.current) {
      birdMatRef.current.uniforms.uColor.value.set(nightMode ? '#94a3b8' : '#f8fafc');
    }
    if (skyMatRef.current) {
      skyMatRef.current.uniforms.uSunDir.value
        .set(nightMode ? -95 : 140, nightMode ? 72 : 82, nightMode ? -105 : -85)
        .normalize();
    }
  }, [nightMode]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const { weatherMode, simPaused, simSpeed } = usePortStore.getState();
    const preset = WEATHER_PRESETS[weatherMode];
    const effDt = simPaused ? 0 : dt * simSpeed;
    simTimeRef.current += effDt;
    cloudDriftRef.current += effDt * (1 + preset.windKnots * 0.045);
    const t = simTimeRef.current;
    const cloudT = cloudDriftRef.current;

    if (skyMatRef.current) {
      const k = 1 - Math.exp(-2.2 * dt);
      skyTargets.zenith.set(nightMode ? preset.skyZenithNight : preset.skyZenithDay);
      skyTargets.mid.set(nightMode ? preset.skyMidNight : preset.skyMidDay);
      skyTargets.horizon.set(nightMode ? preset.skyHorizonNight : preset.skyHorizonDay);
      skyTargets.sun.set(nightMode ? '#cbdcf7' : preset.sunColor);

      skyMatRef.current.uniforms.uZenith.value.lerp(skyTargets.zenith, k);
      skyMatRef.current.uniforms.uMid.value.lerp(skyTargets.mid, k);
      skyMatRef.current.uniforms.uHorizon.value.lerp(skyTargets.horizon, k);
      skyMatRef.current.uniforms.uSunColor.value.lerp(skyTargets.sun, k);
    }

    if (starsRef.current) {
      starsRef.current.visible = nightMode && preset.cloudCoverage < 0.65;
    }

    if (birdMatRef.current) {
      birdMatRef.current.uniforms.uTime.value = t;
    }

    const birds = birdRef.current;
    if (birds) {
      birds.visible = !preset.hideBirds;
      if (birds.visible) {
        for (let i = 0; i < birdSpecs.length; i++) {
          const b = birdSpecs[i];
          const ang = b.offset + t * b.speed;
          const x = b.cx + Math.cos(ang) * b.rx;
          const z = b.cz + Math.sin(ang) * b.rz;
          const y = b.cy + Math.sin(t * 0.9 + b.offset) * b.bobAmp;
          const dx = -Math.sin(ang) * b.rx * b.speed;
          const dz = Math.cos(ang) * b.rz * b.speed;
          const heading = Math.atan2(dx, dz);

          _bObj.position.set(x, y, z);
          _bObj.rotation.set(0, heading, Math.sin(ang) * 0.14);
          _bObj.scale.setScalar(b.scale);
          _bObj.updateMatrix();
          birds.setMatrixAt(i, _bObj.matrix);
        }
        birds.instanceMatrix.needsUpdate = true;
      }
    }

    const clouds = cloudRef.current;
    if (clouds) {
      const targetCloudCount = Math.max(
        1,
        Math.min(cloudPuffs.length, Math.round(cloudPuffs.length * (0.35 + preset.cloudCoverage * 0.65)))
      );
      clouds.count = targetCloudCount;
      for (let i = 0; i < targetCloudCount; i++) {
        const cp = cloudPuffs[i];
        const wrappedX = (((cp.baseX + cloudT * cp.speed + 460) % 920) + 920) % 920 - 460;
        _cObj.position.set(wrappedX, cp.baseY, cp.baseZ);
        _cObj.quaternion.copy(state.camera.quaternion);
        _cObj.scale.set(cp.sx, cp.sy, 1);
        _cObj.updateMatrix();
        clouds.setMatrixAt(i, _cObj.matrix);
      }
      clouds.instanceMatrix.needsUpdate = true;
    }

    if (cloudMatRef.current) {
      skyTargets.cloudDry.set(nightMode ? '#6e8bb5' : '#fffaf0');
      skyTargets.cloudStorm.set(nightMode ? '#1e293b' : '#475569');
      skyTargets.cloudDry.lerp(skyTargets.cloudStorm, preset.cloudDarkness);
      cloudMatRef.current.color.lerp(skyTargets.cloudDry, 1 - Math.exp(-2.2 * dt));
      const targetOp = nightMode
        ? 0.25 + preset.cloudCoverage * 0.25
        : 0.62 + preset.cloudCoverage * 0.30;
      cloudMatRef.current.opacity = THREE.MathUtils.damp(cloudMatRef.current.opacity, targetOp, 2.2, dt);
    }
  });

  return (
    <group name="AtmosphereAndWildlife">
      {/* 360° Rayleigh/Mie Coastal Atmospheric Sky Dome */}
      <mesh renderOrder={-10} raycast={NO_OP_RAYCAST}>
        <sphereGeometry args={[2100, 32, 18]} />
        <shaderMaterial
          ref={skyMatRef}
          vertexShader={SKY_DOME_VERT}
          fragmentShader={SKY_DOME_FRAG}
          uniforms={skyUniforms}
          side={THREE.BackSide}
          depthWrite={false}
          fog={false}
        />
      </mesh>

      {/* GPU-Flapping Coastal Seabirds */}
      <instancedMesh ref={birdRef} geometry={birdGeo} args={[undefined, undefined, birdCount]} raycast={NO_OP_RAYCAST}>
        <shaderMaterial ref={birdMatRef} {...birdShader} />
      </instancedMesh>

      {/* Soft Drifting Coastal Clouds */}
      <instancedMesh ref={cloudRef} args={[undefined, undefined, cloudPuffs.length]} raycast={NO_OP_RAYCAST}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          ref={cloudMatRef}
          map={cloudTex}
          color={nightMode ? '#6e8bb5' : '#fffaf0'}
          transparent
          opacity={nightMode ? 0.28 : 0.78}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Night Starfield Dome (hidden during heavy cloud overcast) */}
      {nightMode && (
        <points ref={starsRef} geometry={starsGeo} raycast={NO_OP_RAYCAST}>
          <pointsMaterial color="#e2e8f0" size={2.4} sizeAttenuation={false} transparent opacity={0.85} />
        </points>
      )}
    </group>
  );
}
