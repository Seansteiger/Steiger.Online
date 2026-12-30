'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { NeoGesture } from '@/components/ui/NeoGestureBar';
import { mergeStaticHierarchy } from '@/lib/mergeStaticGroup';

const NEO_MODEL_URL = '/models/neo.glb';

export interface NeoCharacterProps {
  gesture: NeoGesture;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  showPortalGun?: boolean;
  clickable?: boolean;
  onSelect?: () => void;
  gunTipRef?: React.MutableRefObject<THREE.Vector3>;
  enableHeadLook?: boolean;
}

// Pre-allocated scratch math objects (zero allocations inside useFrame)
const _tmpTargetMat = new THREE.Matrix4();
const _tmpParentInvMat = new THREE.Matrix4();
const _tmpLocalMat = new THREE.Matrix4();
const _tmpHandPos = new THREE.Vector3();
const _tmpHandQuat = new THREE.Quaternion();
const _tmpHandScale = new THREE.Vector3();
const _tmpHolsterPos = new THREE.Vector3();
const _tmpHolsterQuat = new THREE.Quaternion();
const _tmpHolsterScale = new THREE.Vector3();

// Hand.R grip offset: center of palm/fingers (+Y extends ~0.135m from wrist, +Z faces UP toward sky)
const HAND_OFFSET_MAT = new THREE.Matrix4().compose(
  new THREE.Vector3(0, 0.08, 0.025),
  new THREE.Quaternion(),
  new THREE.Vector3(1, 1, 1),
);

// Right-hip holster offset in Hips local space (-X is Neo's right hip outside his lab coat).
// Barrel (+Y) angles downward & slightly forward; glowing green dome (+Z) faces outward (-X).
const HOLSTER_BARREL_Y = new THREE.Vector3(-0.08, -0.95, 0.30).normalize();
const HOLSTER_DOME_HINT = new THREE.Vector3(-0.98, 0.06, 0.18).normalize();
const HOLSTER_SIDE_X = new THREE.Vector3().crossVectors(HOLSTER_BARREL_Y, HOLSTER_DOME_HINT).normalize();
const HOLSTER_DOME_Z = new THREE.Vector3().crossVectors(HOLSTER_SIDE_X, HOLSTER_BARREL_Y).normalize();
const HOLSTER_QUAT = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(HOLSTER_SIDE_X, HOLSTER_BARREL_Y, HOLSTER_DOME_Z),
);
const HOLSTER_OFFSET_MAT = new THREE.Matrix4().compose(
  new THREE.Vector3(-0.24, -0.05, 0.04),
  HOLSTER_QUAT,
  new THREE.Vector3(0.84, 0.84, 0.84),
);

const PRONG_OFFSETS: [number, number, number][] = [
  [0, 0.032, 0],
  [-0.028, -0.017, Math.PI * 0.667],
  [0.028, -0.017, -Math.PI * 0.667],
];

interface PortalGunGroupProps {
  tipRef: React.MutableRefObject<THREE.Group | null>;
  active: boolean;
}

/**
 * Richly detailed 3D Rick-and-Morty-style Portal Gun (~0.30m long).
 * Mounted as a normal direct child of <NeoCharacter> and synced every frame
 * to either Hand.R (while firing) or Hips right-side holster (always visible!).
 * Local frame: +Y = emitter barrel forward, +Z = glowing fluid dome UP, -Z = ergonomic grip.
 */
function PortalGunGroup({ tipRef, active }: PortalGunGroupProps) {
  const gunStaticRef = useRef<THREE.Group>(null);
  const fluidMatRef = useRef<THREE.MeshLambertMaterial>(null);
  const lensMatRef = useRef<THREE.MeshLambertMaterial>(null);
  const prongMatRefs = useRef<(THREE.MeshLambertMaterial | null)[]>([]);

  // Shared materials so mergeStaticHierarchy collapses 20+ chassis meshes into ~6 draw calls
  const gunMats = useMemo(
    () => ({
      darkGrip: new THREE.MeshLambertMaterial({
        color: '#1a2333',
      }),
      chassis: new THREE.MeshPhongMaterial({
        color: '#e2e8f0',
        shininess: 78,
        specular: '#ffffff',
      }),
      metalDark: new THREE.MeshPhongMaterial({
        color: '#334155',
        shininess: 85,
        specular: '#cbd5e1',
      }),
      metalMid: new THREE.MeshPhongMaterial({
        color: '#475569',
        shininess: 85,
        specular: '#cbd5e1',
      }),
      metalLight: new THREE.MeshPhongMaterial({
        color: '#94a3b8',
        shininess: 100,
        specular: '#e2e8f0',
      }),
      sightStrip: new THREE.MeshLambertMaterial({
        color: '#4ade80',
        emissive: '#22c55e',
        emissiveIntensity: 0.7,
        toneMapped: false,
      }),
      readoutGreen: new THREE.MeshLambertMaterial({
        color: '#86efac',
        emissive: '#22c55e',
        emissiveIntensity: 1.9,
        toneMapped: false,
      }),
      readoutLime: new THREE.MeshLambertMaterial({
        color: '#bef264',
        emissive: '#84cc16',
        emissiveIntensity: 1.7,
        toneMapped: false,
      }),
      readoutRed: new THREE.MeshLambertMaterial({
        color: '#f87171',
        emissive: '#ef4444',
        emissiveIntensity: 1.8,
        toneMapped: false,
      }),
    }),
    [],
  );

  useEffect(() => {
    gunMats.sightStrip.emissiveIntensity = active ? 1.8 : 0.7;
  }, [active, gunMats]);

  useEffect(() => {
    return () => {
      Object.values(gunMats).forEach((m) => m.dispose());
    };
  }, [gunMats]);

  useLayoutEffect(() => {
    const root = gunStaticRef.current;
    if (!root) return;
    const res = mergeStaticHierarchy(root);
    return () => res.dispose();
  }, []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const pulse = 1 + Math.sin(t * (active ? 8.5 : 2.8)) * (active ? 0.18 : 0.08);

    if (fluidMatRef.current) {
      fluidMatRef.current.emissiveIntensity = (active ? 2.5 : 1.1) * pulse;
    }
    if (lensMatRef.current) {
      lensMatRef.current.emissiveIntensity = (active ? 3.1 : 0.6) * pulse;
    }
    for (let i = 0; i < prongMatRefs.current.length; i++) {
      const m = prongMatRefs.current[i];
      if (m) m.emissiveIntensity = (active ? 2.2 : 0.45) * pulse;
    }
  });

  return (
    <group name="neo-portal-gun">
      <group ref={gunStaticRef} name="neo-portal-gun-static">
        {/* Dark ribbed ergonomic handle + trigger guard gripped right in Neo's palm */}
        <mesh position={[0, -0.015, -0.028]} rotation={[-0.28, 0, 0]} receiveShadow material={gunMats.darkGrip}>
          <boxGeometry args={[0.042, 0.105, 0.072]} />
        </mesh>
        {/* Subtle rubberized grip ribs */}
        {[-0.042, -0.024, -0.006, 0.012].map((ry, i) => (
          <mesh key={i} position={[0, ry, -0.036]} rotation={[-0.28, 0, 0]} receiveShadow material={gunMats.darkGrip}>
            <boxGeometry args={[0.045, 0.008, 0.056]} />
          </mesh>
        ))}
        {/* Trigger guard loop */}
        <mesh position={[0, 0.038, -0.012]} material={gunMats.metalDark}>
          <boxGeometry args={[0.018, 0.038, 0.034]} />
        </mesh>
        {/* Pommel base cap */}
        <mesh position={[0, -0.068, -0.046]} rotation={[-0.28, 0, 0]} material={gunMats.metalMid}>
          <boxGeometry args={[0.048, 0.014, 0.066]} />
        </mesh>

        {/* Main sculpted brushed-aluminum / light-grey chassis (0.085 x 0.24 x 0.085) */}
        <mesh position={[0, 0.088, 0.032]} receiveShadow material={gunMats.chassis}>
          <boxGeometry args={[0.085, 0.24, 0.074]} />
        </mesh>

        {/* Chamfered top spine cap for iconic rounded silhouette */}
        <mesh position={[0, 0.086, 0.071]} receiveShadow material={gunMats.chassis}>
          <boxGeometry args={[0.068, 0.218, 0.016]} />
        </mesh>

        {/* Chamfered side trim panels */}
        <mesh position={[-0.045, 0.095, 0.032]} material={gunMats.metalLight}>
          <boxGeometry args={[0.012, 0.195, 0.052]} />
        </mesh>
        <mesh position={[0.045, 0.095, 0.032]} material={gunMats.metalLight}>
          <boxGeometry args={[0.012, 0.195, 0.052]} />
        </mesh>

        {/* Side glowing green energy sight strips */}
        <mesh position={[-0.0515, 0.105, 0.032]} material={gunMats.sightStrip}>
          <boxGeometry args={[0.004, 0.09, 0.012]} />
        </mesh>
        <mesh position={[0.0515, 0.105, 0.032]} material={gunMats.sightStrip}>
          <boxGeometry args={[0.004, 0.09, 0.012]} />
        </mesh>

        {/* Brushed chrome collar ring anchoring the large glass fluid dome */}
        <mesh position={[0, 0.102, 0.078]} rotation={[Math.PI / 2, 0, 0]} material={gunMats.metalLight}>
          <cylinderGeometry args={[0.052, 0.057, 0.02, 24]} />
        </mesh>

        {/* Rear dimensional readout display panel bezel */}
        <mesh position={[0, 0.008, 0.081]} receiveShadow material={gunMats.darkGrip}>
          <boxGeometry args={[0.056, 0.032, 0.012]} />
        </mesh>
        {/* Dimensional coordinates LED readouts */}
        <mesh position={[-0.012, 0.012, 0.088]} material={gunMats.readoutGreen}>
          <boxGeometry args={[0.018, 0.009, 0.004]} />
        </mesh>
        <mesh position={[0.014, 0.012, 0.088]} material={gunMats.readoutLime}>
          <boxGeometry args={[0.016, 0.009, 0.004]} />
        </mesh>
        <mesh position={[-0.012, 0.002, 0.088]} material={gunMats.readoutGreen}>
          <boxGeometry args={[0.012, 0.005, 0.004]} />
        </mesh>
        <mesh position={[0.012, 0.002, 0.088]} material={gunMats.readoutRed}>
          <sphereGeometry args={[0.004, 8, 8]} />
        </mesh>

        {/* Rear metallic heel cap */}
        <mesh position={[0, -0.034, 0.032]} material={gunMats.metalMid}>
          <boxGeometry args={[0.076, 0.018, 0.064]} />
        </mesh>

        {/* Front metallic emitter barrel ring */}
        <mesh position={[0, 0.214, 0.032]} material={gunMats.metalDark}>
          <cylinderGeometry args={[0.038, 0.044, 0.032, 22]} />
        </mesh>
        {/* Brushed silver muzzle bevel collar */}
        <mesh position={[0, 0.232, 0.032]} material={gunMats.metalLight}>
          <cylinderGeometry args={[0.033, 0.038, 0.014, 22]} />
        </mesh>

        {/* 3 distinct metallic nozzle prong base mounts */}
        {PRONG_OFFSETS.map(([px, pz], idx) => (
          <mesh key={idx} position={[px, 0.246, 0.032 + pz]} material={gunMats.metalMid}>
            <cylinderGeometry args={[0.008, 0.011, 0.02, 10]} />
          </mesh>
        ))}
      </group>

      {/* Dynamic/animated pulsing core, glass dome, lens, and glowing prong tips */}
      {/* Inner glowing emerald-lime portal fluid sphere (pulsing) */}
      <mesh position={[0, 0.102, 0.092]} userData={{ noMerge: true }}>
        <sphereGeometry args={[0.042, 20, 18]} />
        <meshLambertMaterial
          ref={fluidMatRef}
          color="#22c55e"
          emissive="#4ade80"
          emissiveIntensity={2.5}
          toneMapped={false}
        />
      </mesh>

      {/* Large translucent glass fluid dome (radius 0.052m, specular sheen) */}
      <mesh position={[0, 0.102, 0.092]} userData={{ noMerge: true }}>
        <sphereGeometry args={[0.052, 24, 20]} />
        <meshPhongMaterial
          color="#bbf7d0"
          shininess={120}
          specular="#ffffff"
          transparent
          opacity={0.42}
          depthWrite={false}
        />
      </mesh>

      {/* Bright glowing inner emitter lens */}
      <mesh position={[0, 0.24, 0.032]} userData={{ noMerge: true }}>
        <cylinderGeometry args={[0.024, 0.024, 0.008, 18]} />
        <meshLambertMaterial
          ref={lensMatRef}
          color="#ecfccb"
          emissive="#4ade80"
          emissiveIntensity={3.1}
          toneMapped={false}
        />
      </mesh>

      {/* 3 glowing emerald emitter prong tips */}
      {PRONG_OFFSETS.map(([px, pz], idx) => (
        <mesh
          key={idx}
          position={[px, 0.268, 0.032 + pz]}
          userData={{ noMerge: true }}
        >
          <cylinderGeometry args={[0.0045, 0.0075, 0.032, 10]} />
          <meshLambertMaterial
            ref={(el) => {
              prongMatRefs.current[idx] = el;
            }}
            color="#86efac"
            emissive="#22c55e"
            emissiveIntensity={2.2}
            toneMapped={false}
          />
        </mesh>
      ))}

      {/* World-space muzzle tip anchor synced every frame for PortalBeam */}
      <group ref={tipRef} position={[0, 0.28, 0.015]} userData={{ noMerge: true }} />
    </group>
  );
}

function findBoneRobust(
  root: THREE.Object3D,
  exactNames: string[],
  pattern: RegExp,
): THREE.Object3D | null {
  for (const name of exactNames) {
    const found = root.getObjectByName(name);
    if (found) return found;
  }
  let match: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (match) return;
    if (obj.name && pattern.test(obj.name)) {
      match = obj;
    }
  });
  return match;
}

export function NeoCharacter({
  gesture,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  showPortalGun = false,
  clickable = false,
  onSelect,
  gunTipRef,
  enableHeadLook = true,
}: NeoCharacterProps) {
  const groupRef = useRef<THREE.Group>(null);
  const gunGroupRef = useRef<THREE.Group>(null);
  const localTipRef = useRef<THREE.Group | null>(null);
  const activeActionRef = useRef<THREE.AnimationAction | null>(null);
  const drawBlendRef = useRef(showPortalGun ? 1 : 0);
  const [hovered, setHovered] = useState(false);

  const { scene, animations } = useGLTF(NEO_MODEL_URL);

  const { clonedScene, handBone, hipsBone, headBone, createdMaterials } = useMemo(() => {
    const clone = SkeletonUtils.clone(scene);
    const created: THREE.Material[] = [];
    const convertedMap = new Map<THREE.Material, THREE.MeshLambertMaterial>();

    const toLambert = (mat: THREE.Material): THREE.Material => {
      if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        return mat;
      }
      const cached = convertedMap.get(mat);
      if (cached) return cached;
      const std = mat as THREE.MeshStandardMaterial;
      const lambert = new THREE.MeshLambertMaterial({
        map: std.map,
        color: std.color,
        transparent: std.transparent,
        opacity: std.opacity,
        side: std.side,
        alphaTest: std.alphaTest,
        vertexColors: std.vertexColors,
        name: std.name,
      });
      convertedMap.set(mat, lambert);
      created.push(lambert);
      return lambert;
    };

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(toLambert);
        } else if (mesh.material) {
          mesh.material = toLambert(mesh.material);
        }
      }
    });

    const hand = findBoneRobust(clone, ['Hand.R', 'HandR', 'mixamorigRightHand'], /hand.*r/i);
    const hips = findBoneRobust(clone, ['Hips', 'Pelvis', 'mixamorigHips'], /hips|pelvis/i);
    const head = findBoneRobust(clone, ['Head', 'mixamorigHead'], /^head$/i);
    return {
      clonedScene: clone,
      handBone: hand,
      hipsBone: hips,
      headBone: head,
      createdMaterials: created,
    };
  }, [scene]);

  useEffect(() => {
    return () => {
      createdMaterials.forEach((mat) => mat.dispose());
    };
  }, [createdMaterials]);

  const { actions } = useAnimations(animations, groupRef);

  // Smooth cursor state when Neo is clickable in the town plaza
  useEffect(() => {
    if (!clickable) {
      setHovered(false);
      return;
    }
    document.body.style.cursor = hovered ? 'pointer' : 'auto';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovered, clickable]);

  // Velocity-matched cross-fade between Idle, Wave, PortalShoot, and Dance clips
  useEffect(() => {
    if (!actions) return;

    const targetAction = actions[gesture] ?? actions['Idle'] ?? Object.values(actions)[0];
    if (!targetAction) return;

    const prevAction = activeActionRef.current;

    targetAction.enabled = true;
    targetAction.setEffectiveTimeScale(1);
    targetAction.setEffectiveWeight(1);

    if (gesture === 'PortalShoot') {
      targetAction.setLoop(THREE.LoopOnce, 1);
      targetAction.clampWhenFinished = true;
    } else {
      targetAction.setLoop(THREE.LoopRepeat, Infinity);
      targetAction.clampWhenFinished = false;
    }

    if (prevAction && prevAction !== targetAction) {
      targetAction.reset().play();
      prevAction.crossFadeTo(targetAction, 0.36, true);
    } else if (!prevAction) {
      targetAction.reset().fadeIn(0.24).play();
    } else {
      targetAction.reset().play();
    }

    activeActionRef.current = targetAction;
  }, [actions, gesture]);

  // Clean up mixer action fade on unmount
  useEffect(() => {
    return () => {
      activeActionRef.current?.fadeOut(0.15);
    };
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.033);

    // Subtle natural cursor head-tracking while standing Idle
    if (enableHeadLook && gesture === 'Idle' && headBone) {
      const targetYaw = THREE.MathUtils.clamp(state.pointer.x * 0.24, -0.26, 0.26);
      const targetPitch = THREE.MathUtils.clamp(-state.pointer.y * 0.14, -0.14, 0.14);
      headBone.rotation.y = THREE.MathUtils.damp(headBone.rotation.y, targetYaw, 4.5, dt);
      headBone.rotation.x = THREE.MathUtils.damp(headBone.rotation.x, targetPitch, 4.5, dt);
    }

    // Smoothly interpolate portal gun between hip holster (0) and right-hand grip (1)
    drawBlendRef.current = THREE.MathUtils.damp(
      drawBlendRef.current,
      showPortalGun ? 1 : 0,
      9.5,
      dt,
    );
    const blend = drawBlendRef.current;

    // Track portal gun directly from live bone world matrices in local groupRef space
    const gunGroup = gunGroupRef.current;
    const parent = groupRef.current;
    if (gunGroup && parent && (handBone || hipsBone)) {
      parent.updateWorldMatrix(true, false);
      _tmpParentInvMat.copy(parent.matrixWorld).invert();

      const holsterBone = hipsBone ?? handBone!;
      const holsterOffset = hipsBone ? HOLSTER_OFFSET_MAT : HAND_OFFSET_MAT;
      holsterBone.updateWorldMatrix(true, false);
      _tmpTargetMat.multiplyMatrices(holsterBone.matrixWorld, holsterOffset);
      _tmpLocalMat.multiplyMatrices(_tmpParentInvMat, _tmpTargetMat);
      _tmpLocalMat.decompose(_tmpHolsterPos, _tmpHolsterQuat, _tmpHolsterScale);

      const gripBone = handBone ?? hipsBone!;
      const gripOffset = handBone ? HAND_OFFSET_MAT : HOLSTER_OFFSET_MAT;
      gripBone.updateWorldMatrix(true, false);
      _tmpTargetMat.multiplyMatrices(gripBone.matrixWorld, gripOffset);
      _tmpLocalMat.multiplyMatrices(_tmpParentInvMat, _tmpTargetMat);
      _tmpLocalMat.decompose(_tmpHandPos, _tmpHandQuat, _tmpHandScale);

      gunGroup.position.lerpVectors(_tmpHolsterPos, _tmpHandPos, blend);
      gunGroup.quaternion.slerpQuaternions(_tmpHolsterQuat, _tmpHandQuat, blend);
      gunGroup.scale.lerpVectors(_tmpHolsterScale, _tmpHandScale, blend);
      gunGroup.updateMatrixWorld(true);
    }

    // Keep gunTipRef synced to the live world-space muzzle nozzle position every frame
    if (localTipRef.current && gunTipRef) {
      localTipRef.current.getWorldPosition(gunTipRef.current);
    }
  });

  return (
    <group
      ref={groupRef}
      name="neo-character"
      position={position}
      rotation={rotation}
      scale={scale}
      onPointerOver={(e) => {
        if (!clickable) return;
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={(e) => {
        if (!clickable) return;
        e.stopPropagation();
        setHovered(false);
      }}
      onClick={(e) => {
        if (!clickable || !onSelect) return;
        e.stopPropagation();
        onSelect();
      }}
    >
      <primitive object={clonedScene} />

      {/* Direct-child Portal Gun tracked imperatively to Hand.R (firing) or Hips (holstered) */}
      <group ref={gunGroupRef} name="neo-portal-gun-anchor">
        <PortalGunGroup tipRef={localTipRef} active={showPortalGun} />
      </group>

      {/* Generous invisible hit capsule so clicking Neo in the plaza is effortless */}
      {clickable && (
        <mesh position={[0, 0.92, 0]}>
          <capsuleGeometry args={[0.42, 1.05, 6, 12]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      )}
    </group>
  );
}

useGLTF.preload(NEO_MODEL_URL);
