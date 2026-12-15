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
    float wave1 = sin(vWorldPos.z * 0.55 + vWorldPos.x * 0.45 - uTime * 2.3) * 0.5 + 0.5;
    float wave2 = sin(vWorldPos.z * 1.35 - vWorldPos.x * 0.9 - uTime * 3.1) * 0.5 + 0.5;
    float edgeFade = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159);
    float foam = smoothstep(0.45, 0.95, wave1 * 0.65 + wave2 * 0.35);
    float alpha = (0.14 + 0.28 * foam) * edgeFade;
    gl_FragColor = vec4(0.92, 0.97, 1.0, alpha);
  }
`;

/**
 * Real Three.js reflective Arabian Sea surface (`Water`) with 3D vertex ocean waves,
 * crisp multi-scale directional ripple texture, wave-crest whitecaps & rolling coastal surf.
 */
export function JnpaWaterPlane({ nightMode = false }: { nightMode?: boolean }) {
  const normalMap = useMemo(() => getOceanWaveNormalMap(), []);

  const water = useMemo(() => {
    // Subdivided coastal harbor mesh so genuine 3D ocean swells & wave crests undulate across the sea
    const geom = new THREE.PlaneGeometry(8000, 8000, 112, 112);
    const w = new Water(geom, {
      textureWidth: 256,
      textureHeight: 256,
      waterNormals: normalMap,
      sunDirection: new THREE.Vector3(140, 82, -85).normalize(),
      sunColor: 0xfff0d4,
      waterColor: 0x0b4a69,
      distortionScale: 3.8,
      fog: true,
    });
    w.rotation.x = -Math.PI / 2;
    w.position.y = -0.35;
    if (w.material.uniforms.size) {
      w.material.uniforms.size.value = 14.5;
    }

    // Inject multi-directional 3D ocean wave displacement + coastal texture & whitecap foam into Water shader
    w.material.vertexShader = w.material.vertexShader
      .replace(
        'varying vec4 worldPosition;',
        `varying vec4 worldPosition;
        varying float vWaveCrest;`
      )
      .replace(
        'mirrorCoord = modelMatrix * vec4( position, 1.0 );',
        `vec3 wPos = position;
        float w1 = sin(wPos.x * 0.055 + wPos.y * 0.032 + time * 1.45) * 0.075;
        float w2 = cos(wPos.x * 0.095 - wPos.y * 0.068 - time * 1.85) * 0.055;
        float w3 = sin(wPos.x * 0.18 + wPos.y * 0.14 + time * 2.4) * 0.032;
        float waveHeight = w1 + w2 + w3;
        wPos.z += waveHeight;
        vWaveCrest = clamp((waveHeight + 0.04) / 0.16, 0.0, 1.0);
        mirrorCoord = modelMatrix * vec4( wPos, 1.0 );`
      )
      .replace(
        'vec4 mvPosition =  modelViewMatrix * vec4( position, 1.0 );',
        'vec4 mvPosition = modelViewMatrix * vec4( wPos, 1.0 );'
      );

    w.material.fragmentShader = w.material.fragmentShader
      .replace(
        'varying vec4 worldPosition;',
        `varying vec4 worldPosition;
        varying float vWaveCrest;`
      )
      .replace(
        'vec3 scatter = max( 0.0, dot( surfaceNormal, eyeDirection ) ) * waterColor;',
        `float coastalBlend = smoothstep(-260.0, -25.0, worldPosition.x);
        vec3 coastalTint = mix(waterColor, waterColor * vec3(1.18, 1.38, 1.28), coastalBlend * 0.55);
        float chopTexture = smoothstep(0.15, 0.85, abs(noise.x) * 0.65 + abs(noise.z) * 0.65);
        coastalTint = mix(coastalTint * 0.86, coastalTint * 1.16, chopTexture);
        vec3 scatter = max( 0.0, dot( surfaceNormal, eyeDirection ) ) * coastalTint;`
      )
      .replace(
        'vec3 outgoingLight = albedo;',
        `float whitecap = smoothstep(0.68, 0.96, vWaveCrest * 0.65 + (noise.y * 0.5 + 0.5) * 0.45);
        vec3 outgoingLight = mix(albedo, vec3(0.88, 0.94, 0.97), whitecap * 0.24);`
      );
    w.material.needsUpdate = true;

    // Throttle expensive planar reflection render pass to every 2nd frame while animating waves & normals at 60Hz
    const origOnBeforeRender = w.onBeforeRender;
    let renderTick = 0;
    w.onBeforeRender = function throttledBeforeRender(renderer, scene, camera, geometry, material, group) {
      if (renderTick < 4 || renderTick % 2 === 0) {
        origOnBeforeRender.call(w, renderer, scene, camera, geometry, material, group);
      }
      renderTick += 1;
    };

    return w;
  }, [normalMap]);

  useEffect(() => {
    const u = water.material.uniforms;
    if (u.waterColor) u.waterColor.value.setHex(nightMode ? 0x041326 : 0x0b4a69);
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

  // Rolling coastal surf ribbons hugging concrete seawalls, BMCT, Elephanta & breakwater
  const surfGeo = useMemo(() => {
    const parts: GeometryPart[] = [];
    const strips: [number, number][][] = [
      [[-32.5, -74], [-32.5, -48]],
      [[-32.5, -46], [-32.5, -2]],
      [[-32.5, 0], [-32.5, 48]],
      [[-36.5, 48], [-51.5, 90]],
      [[-64.5, 117], [-94.5, 196]],
      [[-22, -84], [-64, -106]],
      [[-118, -80], [-112, -20], [-118, 42]],
    ];
    strips.forEach((pts) => {
      const g = buildPolylineRibbonGeometry(pts, 2.2, -0.32, -0.29);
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
      water.material.uniforms.time.value += dt * 0.95;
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
