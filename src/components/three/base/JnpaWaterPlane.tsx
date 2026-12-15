import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { buildMergedGeometry, type GeometryPart } from '../../../utils/geoHelpers';
import { buildPolylineRibbonGeometry } from '../../../utils/gisProjection';
import { getOceanWaveNormalMap } from '../../../utils/pbrTextures';

const SURF_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SURF_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    float wave = sin(vWorldPos.z * 0.65 - uTime * 2.1 + vWorldPos.x * 0.35) * 0.5 + 0.5;
    float edgeFade = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159);
    float alpha = (0.10 + 0.16 * wave) * edgeFade;
    gl_FragColor = vec4(0.88, 0.95, 0.98, alpha);
  }
`;

/**
 * Real Three.js reflective Arabian Sea surface (`Water`) with 256x256 reflection target
 * throttled to every 3rd frame for locked 60+ FPS, plus soft animated quay surf ripples.
 */
export function JnpaWaterPlane({ nightMode = false }: { nightMode?: boolean }) {
  const normalMap = useMemo(() => getOceanWaveNormalMap(), []);

  const water = useMemo(() => {
    const geom = new THREE.PlaneGeometry(8000, 8000);
    const w = new Water(geom, {
      textureWidth: 256,
      textureHeight: 256,
      waterNormals: normalMap,
      sunDirection: new THREE.Vector3(140, 82, -85).normalize(),
      sunColor: 0xfff0d4,
      waterColor: 0x0b4664,
      distortionScale: 2.4,
      fog: true,
    });
    w.rotation.x = -Math.PI / 2;
    w.position.y = -0.35;
    if (w.material.uniforms.size) {
      w.material.uniforms.size.value = 5.5;
    }

    // Throttle expensive planar reflection render pass to every 3rd frame while animating normals at 60Hz
    const origOnBeforeRender = w.onBeforeRender;
    let renderTick = 0;
    w.onBeforeRender = function throttledBeforeRender(renderer, scene, camera, geometry, material, group) {
      if (renderTick < 4 || renderTick % 3 === 0) {
        origOnBeforeRender.call(w, renderer, scene, camera, geometry, material, group);
      }
      renderTick += 1;
    };

    return w;
  }, [normalMap]);

  useEffect(() => {
    const u = water.material.uniforms;
    if (u.waterColor) u.waterColor.value.setHex(nightMode ? 0x041326 : 0x0b4664);
    if (u.sunColor) u.sunColor.value.setHex(nightMode ? 0x9fc2f0 : 0xfff0d4);
    if (u.sunDirection) {
      u.sunDirection.value
        .set(nightMode ? -95 : 140, nightMode ? 72 : 82, nightMode ? -105 : -85)
        .normalize();
    }
  }, [water, nightMode]);

  useEffect(() => {
    return () => {
      water.geometry.dispose();
      water.material.dispose();
    };
  }, [water]);

  // Subtle animated surf ribbons hugging only the concrete quay walls & breakwater (zero harsh outlines)
  const surfGeo = useMemo(() => {
    const parts: GeometryPart[] = [];
    const strips: [number, number][][] = [
      [[-32.4, -74], [-32.4, -48]],
      [[-32.4, -46], [-32.4, -2]],
      [[-32.4, 0], [-32.4, 48]],
      [[-36.5, 48], [-51.5, 90]],
      [[-64.5, 117], [-94.5, 196]],
      [[-22, -84], [-64, -106]],
    ];
    strips.forEach((pts) => {
      const g = buildPolylineRibbonGeometry(pts, 1.35, -0.32, -0.31);
      if (g) parts.push({ geo: g, pos: [0, 0, 0] });
    });
    const merged = buildMergedGeometry(parts);
    parts.forEach((p) => p.geo.dispose());
    return merged;
  }, []);

  const surfMatRef = useRef<THREE.ShaderMaterial>(null);
  const surfUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (water.material.uniforms.time) {
      water.material.uniforms.time.value += dt * 0.65;
    }
    if (surfMatRef.current) {
      surfMatRef.current.uniforms.uTime.value += dt;
    }
  });

  return (
    <group name="ArabianSea-ReflectiveWater">
      <primitive object={water} />
      {surfGeo && (
        <mesh geometry={surfGeo}>
          <shaderMaterial
            ref={surfMatRef}
            vertexShader={SURF_VERTEX}
            fragmentShader={SURF_FRAGMENT}
            uniforms={surfUniforms}
            transparent
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}
