import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer, Sky } from '@react-three/drei';
import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { usePortStore } from '../../../store/usePortStore';
import { getOceanWaveNormalMap } from '../../../utils/pbrTextures';
import { setWaterReflectedThisFrame } from '../../../utils/perfMonitor';
import { usePublicAssetAvailable } from '../SmartGLBModel';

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

export function GisWaterLayer() {
  const hologramMode = usePortStore((s) => s.hologramMode);
  const hasHdri = usePublicAssetAvailable('/assets/hdri/coastal_daylight.hdr');
  const foamMatRef = useRef<THREE.ShaderMaterial>(null);

  const waveNormalMap = useMemo(() => getOceanWaveNormalMap(), []);
  const sunDirection = useMemo(() => new THREE.Vector3(140, 64, -85).normalize(), []);

  // 8000x8000 reflective Arabian Sea & Thane Creek at y = -0.35 (real sea level for WORLD_SCALE=0.1)
  const waterObject = useMemo(() => {
    const waterGeo = new THREE.PlaneGeometry(8000, 8000);
    const water = new Water(waterGeo, {
      textureWidth: 256,
      textureHeight: 256,
      waterNormals: waveNormalMap,
      sunDirection,
      sunColor: 0xfff1d6,
      waterColor: 0x0b4c70,
      distortionScale: 2.2,
      fog: true,
    });
    water.rotation.x = -Math.PI / 2;
    water.position.set(-180, -0.35, -30);
    if (water.material.uniforms.size) {
      water.material.uniforms.size.value = 3.8;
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

  const foamVert = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
  const foamFrag = `uniform float uTime; varying vec2 vUv;
    void main(){
      float wave = sin(vUv.x * 80.0 + uTime * 1.4) * cos(vUv.y * 80.0 - uTime * 1.1);
      float alpha = smoothstep(0.55, 0.98, wave) * 0.16;
      gl_FragColor = vec4(0.92, 0.97, 1.0, alpha);
    }`;

  return (
    <group name="GIS-WaterAndCoastalLighting">
      <color attach="background" args={[hologramMode ? '#000000' : '#c4d6e6']} />
      {!hologramMode && <fogExp2 attach="fog" args={['#c4d6e6', 0.00095]} />}

      {!hologramMode &&
        (hasHdri ? (
          <EnvErrorBoundary>
            <React.Suspense fallback={null}>
              <Environment files="/assets/hdri/coastal_daylight.hdr" background environmentIntensity={0.75} />
            </React.Suspense>
          </EnvErrorBoundary>
        ) : (
          <>
            <Sky sunPosition={[140, 42, -80]} turbidity={5.0} rayleigh={1.55} mieCoefficient={0.006} mieDirectionalG={0.85} />
            <EnvErrorBoundary>
              <React.Suspense fallback={null}>
                <Environment preset="sunset" environmentIntensity={0.62} />
              </React.Suspense>
            </EnvErrorBoundary>
          </>
        ))}

      <hemisphereLight args={[hologramMode ? '#38bdf8' : '#DCE8F5', hologramMode ? '#020617' : '#6E6659', hologramMode ? 0.95 : 0.72]} />
      <directionalLight
        position={[140, 64, -85]}
        intensity={hologramMode ? 2.2 : 2.9}
        color={hologramMode ? '#e0f2fe' : '#fff1d6'}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.04}
      >
        <orthographicCamera attach="shadow-camera" args={[-165, 165, 165, -175, 10, 460]} />
      </directionalLight>

      {!hologramMode && (
        <>
          <primitive object={waterObject} />
          <mesh position={[-45, -0.31, -15]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[280, 320]} />
            <shaderMaterial
              ref={foamMatRef}
              vertexShader={foamVert}
              fragmentShader={foamFrag}
              uniforms={foamUniforms}
              transparent
              depthWrite={false}
            />
          </mesh>
        </>
      )}

      {hologramMode && (
        <mesh position={[-120, -0.35, -20]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1200, 1200]} />
          <meshBasicMaterial color="#020814" />
        </mesh>
      )}
    </group>
  );
}
