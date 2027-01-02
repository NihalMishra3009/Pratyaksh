import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { usePortStore } from '../../store/usePortStore';
import { WEATHER_PRESETS } from '../../simulation/weatherConfig';
import { NO_OP_RAYCAST } from './sharedAssets';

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

const _bObj = new THREE.Object3D();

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

  const birdRef = useRef<THREE.InstancedMesh>(null);
  const birdMatRef = useRef<THREE.ShaderMaterial>(null);
  const simTimeRef = useRef(0);

  useLayoutEffect(() => {
    if (birdMatRef.current) {
      birdMatRef.current.uniforms.uColor.value.set(nightMode ? '#94a3b8' : '#f8fafc');
    }
  }, [nightMode]);

  useEffect(() => {
    const bMat = birdMatRef.current;
    return () => {
      birdGeo.dispose();
      bMat?.dispose();
    };
  }, [birdGeo]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const {
      weatherMode,
      simPaused,
      simSpeed,
    } = usePortStore.getState();
    const preset = WEATHER_PRESETS[weatherMode];
    const effDt = simPaused ? 0 : dt * simSpeed;
    simTimeRef.current += effDt;
    const t = simTimeRef.current;

    const bMat = birdMatRef.current;
    if (bMat) {
      bMat.uniforms.uTime.value = t;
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
  });

  return (
    <group name="AtmosphereAndWildlife">
      {/* GPU-Flapping Coastal Seabirds */}
      <instancedMesh ref={birdRef} geometry={birdGeo} args={[undefined, undefined, birdCount]} raycast={NO_OP_RAYCAST}>
        <shaderMaterial ref={birdMatRef} {...birdShader} />
      </instancedMesh>
    </group>
  );
}
