import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';

export type KnownModelFile =
  | 'ship_big.glb'
  | 'ship_small.glb'
  | 'sts_crane.glb'
  | 'rtg_crane.glb'
  | 'itv_truck.glb'
  | 'locomotive.glb';

declare const __AVAILABLE_DROPIN_ASSETS__: string[] | undefined;

const assetAvailabilityCache = new Map<string, Promise<boolean>>();

/**
 * Checks whether a public static asset actually exists (avoiding Vite's index.html 200 fallback
 * and skipping unnecessary HEAD requests when build-time asset scan found none).
 */
export function checkPublicAssetExists(url: string): Promise<boolean> {
  if (typeof __AVAILABLE_DROPIN_ASSETS__ !== 'undefined') {
    return Promise.resolve(__AVAILABLE_DROPIN_ASSETS__.includes(url));
  }

  const existing = assetAvailabilityCache.get(url);
  if (existing) return existing;

  const promise = fetch(url, { method: 'HEAD' })
    .then((res) => {
      if (!res.ok) return false;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      // Vite SPA fallback returns text/html for missing files
      if (contentType.includes('text/html')) return false;
      return true;
    })
    .catch(() => false);

  assetAvailabilityCache.set(url, promise);
  return promise;
}

export function usePublicAssetAvailable(url: string): boolean {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    let active = true;
    checkPublicAssetExists(url).then((exists) => {
      if (active) setAvailable(exists);
    });
    return () => {
      active = false;
    };
  }, [url]);

  return available;
}

class GLBErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

interface LoadedGLBInnerProps {
  url: string;
  targetSize: [number, number, number]; // [width X, height Y, length Z]
  rotationY?: number;
}

function LoadedGLBInner({ url, targetSize, rotationY = 0 }: LoadedGLBInnerProps) {
  const gltf = useGLTF(url);

  const normalizedScene = useMemo(() => {
    const cloned = skeletonClone(gltf.scene);

    // Measure raw bounding box
    const rawBox = new THREE.Box3().setFromObject(cloned);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);

    const sx = rawSize.x > 0.001 ? targetSize[0] / rawSize.x : 1;
    const sy = rawSize.y > 0.001 ? targetSize[1] / rawSize.y : 1;
    const sz = rawSize.z > 0.001 ? targetSize[2] / rawSize.z : 1;
    cloned.scale.set(sx, sy, sz);
    cloned.updateMatrixWorld(true);

    // Center X/Z and snap lowest vertex flush to y = 0
    const scaledBox = new THREE.Box3().setFromObject(cloned);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);

    cloned.position.set(-center.x, -scaledBox.min.y, -center.z);

    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if (m && 'envMapIntensity' in m) {
            (m as THREE.MeshStandardMaterial).envMapIntensity = 0.85;
            m.needsUpdate = true;
          }
        });
      }
    });

    return cloned;
  }, [gltf.scene, targetSize]);

  return (
    <group rotation={[0, rotationY, 0]}>
      <primitive object={normalizedScene} />
    </group>
  );
}

export interface SmartGLBModelProps {
  fileName: KnownModelFile;
  targetSize: [number, number, number];
  rotationY?: number;
  fallback: React.ReactNode;
}

/**
 * Loads `/assets/models/<fileName>` when available, auto-scales to exact world dimensions,
 * snaps base flush to y = 0, and cleanly falls back to procedural geometry otherwise.
 */
export function SmartGLBModel({ fileName, targetSize, rotationY = 0, fallback }: SmartGLBModelProps) {
  const url = `/assets/models/${fileName}`;
  const available = usePublicAssetAvailable(url);

  if (!available) {
    return <>{fallback}</>;
  }

  return (
    <GLBErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <LoadedGLBInner url={url} targetSize={targetSize} rotationY={rotationY} />
      </Suspense>
    </GLBErrorBoundary>
  );
}
