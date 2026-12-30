'use client';

import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import {
  TOWN_OVERVIEW_CAMERA,
  type TownBuilding,
} from '@/lib/townData';
import type { IntroPhase } from '@/components/ui/IntroOverlay';
import type { NeoGesture } from '@/components/ui/NeoGestureBar';
import { NeoCharacter } from '@/components/scene/NeoCharacter';
import { IntroTechLab } from '@/components/scene/IntroTechLab';
import { DimensionalPortal, PortalBeam, TownPortalPad } from '@/components/scene/PortalEffect';
import { TownBuildings } from '@/components/scene/TownBuildings';
import { TownEnvironment } from '@/components/scene/TownEnvironment';

export interface CameraGoal {
  position: [number, number, number];
  target: [number, number, number];
  id: number;
}

export interface SteigerWorldCanvasProps {
  introPhase: IntroPhase;
  isNight: boolean;
  buildings: TownBuilding[];
  selectedBuildingId: string | null;
  hoveredBuildingId: string | null;
  neoGesture: NeoGesture;
  cameraGoal: CameraGoal | null;
  onSelectBuilding: (id: string) => void;
  onHoverBuilding: (id: string | null) => void;
  onSelectNeo: () => void;
  onModelReady: () => void;
}

const INTRO_PORTAL_POS: [number, number, number] = [1.18, 1.38, 0.45];
const INTRO_NEO_POS: [number, number, number] = [-0.62, 0, 0];
const INTRO_NEO_ROT: [number, number, number] = [0, 0.12, 0];
const INTRO_NEO_AIM_YAW = 0.65;
const INTRO_FALLBACK_TIP: [number, number, number] = [0.14, 1.39, 0.38];

const TOWN_NEO_POS: [number, number, number] = [0, 0.16, 1.8];
const TOWN_NEO_AIM_YAW = Math.PI - 0.72;
const TOWN_PORTAL_POS: [number, number, number] = [0, 1.55, -1.8];
const TOWN_PAD_POS: [number, number, number] = [0, 0.03, -1.8];
const TOWN_FALLBACK_TIP: [number, number, number] = [0.26, 1.76, 0.86];

const DEFAULT_FOV = 42;
const WARP_FOV = 68;

class SceneErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error('3D scene error:', error);
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

function ModelReadySignal({ onReady }: { onReady: () => void }) {
  const firedRef = useRef(false);
  useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    onReady();
  }, [onReady]);
  return null;
}

interface IntroStageProps {
  introPhase: IntroPhase;
  onModelReady: () => void;
}

function IntroStage({ introPhase, onModelReady }: IntroStageProps) {
  const { camera, size } = useThree();
  const neoWrapRef = useRef<THREE.Group>(null);
  const gunTipRef = useRef(new THREE.Vector3(...INTRO_FALLBACK_TIP));
  const lookTargetRef = useRef(new THREE.Vector3(0, 1.05, 0));
  const desiredPosRef = useRef(new THREE.Vector3(0, 1.32, 3.85));
  const desiredLookRef = useRef(new THREE.Vector3(0, 1.05, 0));

  const phaseStartRef = useRef<number | null>(null);
  const lastPhaseRef = useRef<IntroPhase>(introPhase);

  const [portalOpen, setPortalOpen] = useState(0);
  const [beamVisible, setBeamVisible] = useState(false);
  const [beamProgress, setBeamProgress] = useState(0);

  const lastPortalPushRef = useRef(0);
  const lastBeamPushRef = useRef(0);
  const beamVisibleRef = useRef(false);

  // Reset local choreography whenever intro phase transitions
  useEffect(() => {
    lastPhaseRef.current = introPhase;
    phaseStartRef.current = null;

    if (introPhase === 'greeting') {
      lastPortalPushRef.current = 0;
      lastBeamPushRef.current = 0;
      beamVisibleRef.current = false;
      setPortalOpen(0);
      setBeamVisible(false);
      setBeamProgress(0);
    } else if (introPhase === 'portal') {
      lastPortalPushRef.current = 0;
      lastBeamPushRef.current = 0;
      beamVisibleRef.current = false;
      setPortalOpen(0);
      setBeamVisible(false);
      setBeamProgress(0);
    } else if (introPhase === 'warping') {
      beamVisibleRef.current = false;
      setPortalOpen(1);
      setBeamVisible(false);
    }
  }, [introPhase]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const perspCam = camera as THREE.PerspectiveCamera;

    if (phaseStartRef.current === null) {
      phaseStartRef.current = t;
    }
    const elapsed = t - phaseStartRef.current;

    // Smoothly turn Neo from friendly forward greeting into exact portal-aiming stance
    if (neoWrapRef.current) {
      const targetYaw = introPhase === 'greeting' ? INTRO_NEO_ROT[1] : INTRO_NEO_AIM_YAW;
      neoWrapRef.current.rotation.y = THREE.MathUtils.damp(
        neoWrapRef.current.rotation.y,
        targetYaw,
        6.5,
        dt,
      );
    }

    const isMobile = size.width < 640;
    const aspect = size.width / Math.max(size.height, 1);
    const baseZ = isMobile
      ? THREE.MathUtils.clamp(3.85 * (1.12 / Math.max(aspect, 0.56)), 5.0, 6.6)
      : 3.85;
    const baseX = isMobile ? 0.25 : 0.16;

    if (introPhase === 'greeting') {
      // Gentle slow push-in (baseZ + 0.35 -> baseZ) framing Neo + high-tech lab & Matrix rain
      const greetProgress = THREE.MathUtils.clamp(elapsed / 2.5, 0, 1);
      const greetEase = 1 - Math.pow(1 - greetProgress, 2);
      const greetZ = baseZ + 0.35 * (1 - greetEase);

      desiredPosRef.current.set(baseX, 1.32, greetZ);
      desiredLookRef.current.set(isMobile ? 0.1 : -0.1, 1.04, 0);

      camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredPosRef.current.x, 4.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredPosRef.current.y, 4.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredPosRef.current.z, 4.5, dt);
      lookTargetRef.current.lerp(desiredLookRef.current, Math.min(dt * 4.5, 1));
      camera.lookAt(lookTargetRef.current);

      if (Math.abs(perspCam.fov - DEFAULT_FOV) > 0.05) {
        perspCam.fov = THREE.MathUtils.damp(perspCam.fov, DEFAULT_FOV, 6, dt);
        perspCam.updateProjectionMatrix();
      }
    } else if (introPhase === 'portal') {
      // Gently frame Neo + his extended portal gun + swirling emerald portal
      desiredPosRef.current.set(isMobile ? 0.34 : 0.28, 1.34, baseZ + (isMobile ? 0.25 : 0.16));
      desiredLookRef.current.set(0.28, 1.16, 0.15);

      camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredPosRef.current.x, 4.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredPosRef.current.y, 4.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredPosRef.current.z, 4.2, dt);
      lookTargetRef.current.lerp(desiredLookRef.current, Math.min(dt * 4.2, 1));
      camera.lookAt(lookTargetRef.current);

      // At 0.55s into PortalShoot (steady aim beat), fire live PortalBeam from gunTipRef (1.05s duration)
      if (elapsed >= 0.55) {
        const rawBeam = THREE.MathUtils.clamp((elapsed - 0.55) / 1.05, 0, 1);
        const shouldShow = rawBeam < 1;
        if (shouldShow !== beamVisibleRef.current) {
          beamVisibleRef.current = shouldShow;
          setBeamVisible(shouldShow);
        }
        if (Math.abs(rawBeam - lastBeamPushRef.current) >= 0.025 || rawBeam === 1) {
          lastBeamPushRef.current = rawBeam;
          setBeamProgress(rawBeam);
        }
      }

      // At 0.65s, tear open DimensionalPortal smoothly over 0.75s right where the emerald beam hits
      if (elapsed >= 0.65) {
        const rawOpen = THREE.MathUtils.clamp((elapsed - 0.65) / 0.75, 0, 1);
        const easedOpen = 1 - Math.pow(1 - rawOpen, 3);
        if (Math.abs(easedOpen - lastPortalPushRef.current) >= 0.03 || easedOpen === 1) {
          lastPortalPushRef.current = easedOpen;
          setPortalOpen(easedOpen);
        }
      }
    } else if (introPhase === 'warping') {
      // Smoothly swoop & accelerate straight into the swirling emerald portal (1.1s duration)
      const progress = THREE.MathUtils.clamp(elapsed / 1.02, 0, 1);
      const easeIn = progress * progress;
      const dampLambda = 4.2 + easeIn * 7.2;

      desiredPosRef.current.set(INTRO_PORTAL_POS[0], INTRO_PORTAL_POS[1], INTRO_PORTAL_POS[2] + 0.08);
      desiredLookRef.current.set(INTRO_PORTAL_POS[0], INTRO_PORTAL_POS[1], INTRO_PORTAL_POS[2] - 1.2);

      camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredPosRef.current.x, dampLambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredPosRef.current.y, dampLambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredPosRef.current.z, dampLambda, dt);
      lookTargetRef.current.lerp(desiredLookRef.current, Math.min(dt * dampLambda, 1));
      camera.lookAt(lookTargetRef.current);

      perspCam.fov = THREE.MathUtils.damp(perspCam.fov, WARP_FOV, 4.4 + easeIn * 4.2, dt);
      perspCam.updateProjectionMatrix();
    }
  });

  const neoGesture: NeoGesture = introPhase === 'greeting' ? 'Wave' : 'PortalShoot';

  return (
    <group name="intro-studio-stage">
      <color attach="background" args={['#090d14']} />
      <fog attach="fog" args={['#090d14', 9.5, 22]} />

      {/* Offline dark high-tech studio Environment */}
      <Environment resolution={256} frames={1} environmentIntensity={0.62}>
        <Lightformer
          form="rect"
          intensity={2.2}
          color="#fff8ee"
          position={[3, 5.5, 5]}
          rotation={[0, -0.45, 0]}
          scale={[8, 7, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.6}
          color="#34d399"
          position={[-5, 3, -1]}
          rotation={[0, Math.PI / 2.2, 0]}
          scale={[7, 6, 1]}
        />
        <Lightformer
          form="ring"
          intensity={1.15}
          color="#ffffff"
          position={[0, 7, -3]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={10}
        />
      </Environment>

      {/* Hero lighting on Neo separating him cleanly from the dark tech lab */}
      <ambientLight intensity={0.42} color="#cbd5e1" />
      <directionalLight
        position={[3.5, 6.2, 5.8]}
        intensity={2.2}
        color="#fff7eb"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-2.2, 2.5, 5.2]} intensity={1.05} color="#fff5e6" />
      <directionalLight position={[0, 3.2, -3.5]} intensity={1.1} color="#34d399" />

      {/* Dark high-tech coding lab with servers, desks & Matrix code rain */}
      <IntroTechLab />
      <ContactShadows
        position={[0, 0.005, 0]}
        opacity={0.5}
        scale={6}
        blur={2.2}
        far={3.5}
        color="#000000"
      />

      {/* Neo standing on the left of frame */}
      <Suspense fallback={null}>
        <group ref={neoWrapRef} position={INTRO_NEO_POS} rotation={INTRO_NEO_ROT}>
          <NeoCharacter
            gesture={neoGesture}
            scale={1}
            showPortalGun={introPhase !== 'greeting'}
            clickable={false}
            gunTipRef={gunTipRef}
            enableHeadLook={false}
          />
        </group>
        <ModelReadySignal onReady={onModelReady} />
      </Suspense>

      {/* Portal beam shooting live straight out of Neo's portal gun nozzle */}
      <PortalBeam
        origin={INTRO_FALLBACK_TIP}
        originRef={gunTipRef}
        target={INTRO_PORTAL_POS}
        visible={beamVisible}
        progress={beamProgress}
      />

      {/* Swirling Rick-style emerald dimensional portal opening beside Neo */}
      <DimensionalPortal
        position={INTRO_PORTAL_POS}
        rotation={[0, -0.22, 0]}
        radius={1.18}
        openProgress={portalOpen}
        active={introPhase === 'portal' || introPhase === 'warping'}
      />
    </group>
  );
}

interface TownStageProps {
  isNight: boolean;
  buildings: TownBuilding[];
  selectedBuildingId: string | null;
  hoveredBuildingId: string | null;
  neoGesture: NeoGesture;
  cameraGoal: CameraGoal | null;
  overlayRef: React.RefObject<HTMLDivElement | null>;
  onSelectBuilding: (id: string) => void;
  onHoverBuilding: (id: string | null) => void;
  onSelectNeo: () => void;
  onModelReady: () => void;
}

function TownStage({
  isNight,
  buildings,
  selectedBuildingId,
  hoveredBuildingId,
  neoGesture,
  cameraGoal,
  overlayRef,
  onSelectBuilding,
  onHoverBuilding,
  onSelectNeo,
  onModelReady,
}: TownStageProps) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const townNeoWrapRef = useRef<THREE.Group>(null);
  const gunTipRef = useRef(new THREE.Vector3(...TOWN_FALLBACK_TIP));

  const activeGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const lastGoalIdRef = useRef<number | null>(null);

  // Position camera directly at TOWN_OVERVIEW_CAMERA when entering town
  useEffect(() => {
    const perspCam = camera as THREE.PerspectiveCamera;
    perspCam.fov = DEFAULT_FOV;
    perspCam.updateProjectionMatrix();

    camera.position.set(...TOWN_OVERVIEW_CAMERA.position);
    if (controlsRef.current) {
      controlsRef.current.target.set(...TOWN_OVERVIEW_CAMERA.target);
      controlsRef.current.update();
    } else {
      camera.lookAt(...TOWN_OVERVIEW_CAMERA.target);
    }

    activeGoalRef.current = null;
  }, [camera]);

  // Apply new fly-to goal when cameraGoal prop updates
  useEffect(() => {
    if (!cameraGoal) return;
    if (lastGoalIdRef.current === cameraGoal.id) return;
    lastGoalIdRef.current = cameraGoal.id;
    activeGoalRef.current = {
      pos: new THREE.Vector3(...cameraGoal.position),
      target: new THREE.Vector3(...cameraGoal.target),
    };
  }, [cameraGoal]);

  // Cancel any active fly-to immediately when the user drags, pinches, or scrolls
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const handleStart = () => {
      activeGoalRef.current = null;
    };
    controls.addEventListener('start', handleStart);
    return () => {
      controls.removeEventListener('start', handleStart);
    };
  }, []);

  // Temporary town portal & beam when user triggers PortalShoot in NeoGestureBar
  const [townPortalOpen, setTownPortalOpen] = useState(0);
  const [townPortalActive, setTownPortalActive] = useState(false);
  const [townBeamVisible, setTownBeamVisible] = useState(false);
  const [townBeamProgress, setTownBeamProgress] = useState(0);
  const shotStartRef = useRef<number | null>(null);
  const townBeamVisibleRef = useRef(false);
  const lastShotPushRef = useRef(0);

  useEffect(() => {
    if (neoGesture === 'PortalShoot') {
      shotStartRef.current = null;
      townBeamVisibleRef.current = false;
      lastShotPushRef.current = 0;
      setTownPortalActive(true);
      setTownPortalOpen(0);
      setTownBeamVisible(false);
      setTownBeamProgress(0);
    } else {
      shotStartRef.current = null;
      townBeamVisibleRef.current = false;
      lastShotPushRef.current = 0;
      setTownBeamVisible(false);
      setTownBeamProgress(0);
      setTownPortalOpen(0);
      setTownPortalActive(false);
    }
  }, [neoGesture]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const perspCam = camera as THREE.PerspectiveCamera;

    // Smoothly rotate Neo to aim straight at TOWN_PORTAL_POS when firing PortalShoot
    if (townNeoWrapRef.current) {
      const targetYaw = neoGesture === 'PortalShoot' ? TOWN_NEO_AIM_YAW : 0;
      townNeoWrapRef.current.rotation.y = THREE.MathUtils.damp(
        townNeoWrapRef.current.rotation.y,
        targetYaw,
        6.5,
        dt,
      );
    }

    // Ensure FOV settles back to crisp 42
    if (Math.abs(perspCam.fov - DEFAULT_FOV) > 0.05) {
      perspCam.fov = THREE.MathUtils.damp(perspCam.fov, DEFAULT_FOV, 6.5, dt);
      perspCam.updateProjectionMatrix();
    }

    // Smooth interruptible camera fly-to
    const goal = activeGoalRef.current;
    const controls = controlsRef.current;
    if (goal && controls) {
      const lambda = 5.2;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, goal.pos.x, lambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, goal.pos.y, lambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, goal.pos.z, lambda, dt);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, goal.target.x, lambda, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, goal.target.y, lambda, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, goal.target.z, lambda, dt);
      controls.update();

      const posDist = camera.position.distanceTo(goal.pos);
      const tgtDist = controls.target.distanceTo(goal.target);
      if (posDist < 0.08 && tgtDist < 0.08) {
        camera.position.copy(goal.pos);
        controls.target.copy(goal.target);
        controls.update();
        activeGoalRef.current = null;
      }
    }

    // Drive temporary town portal + live muzzle-tracked beam while Neo plays PortalShoot
    if (neoGesture === 'PortalShoot') {
      if (shotStartRef.current === null) {
        shotStartRef.current = t;
      }
      const elapsed = t - shotStartRef.current;

      if (elapsed >= 0.42 && elapsed < 1.32) {
        if (!townBeamVisibleRef.current) {
          townBeamVisibleRef.current = true;
          setTownBeamVisible(true);
        }
        const rawBeam = THREE.MathUtils.clamp((elapsed - 0.42) / 0.85, 0, 1);
        if (Math.abs(rawBeam - lastShotPushRef.current) >= 0.025 || rawBeam === 1) {
          lastShotPushRef.current = rawBeam;
          setTownBeamProgress(rawBeam);
        }
      } else if (elapsed >= 1.32 && townBeamVisibleRef.current) {
        townBeamVisibleRef.current = false;
        setTownBeamVisible(false);
      }

      if (elapsed >= 0.52 && elapsed < 2.85) {
        setTownPortalOpen((prev) => (prev === 1 ? prev : 1));
      } else if (elapsed >= 2.85 && townPortalOpen !== 0) {
        setTownPortalOpen(0);
      }
    }
  });

  return (
    <group name="town-world-stage">
      <TownEnvironment isNight={isNight} active />

      <TownPortalPad position={TOWN_PAD_POS} active isNight={isNight} />

      <SceneErrorBoundary>
        <Suspense fallback={null}>
          <TownBuildings
            buildings={buildings}
            selectedId={selectedBuildingId}
            hoveredId={hoveredBuildingId}
            isNight={isNight}
            overlayRef={overlayRef}
            onSelect={onSelectBuilding}
            onHover={onHoverBuilding}
          />
        </Suspense>
      </SceneErrorBoundary>

      <SceneErrorBoundary>
        <Suspense fallback={null}>
          <group ref={townNeoWrapRef} position={TOWN_NEO_POS}>
            <NeoCharacter
              gesture={neoGesture}
              scale={1.15}
              showPortalGun={neoGesture === 'PortalShoot'}
              clickable
              onSelect={onSelectNeo}
              gunTipRef={gunTipRef}
              enableHeadLook={neoGesture === 'Idle'}
            />
          </group>
          <ModelReadySignal onReady={onModelReady} />
        </Suspense>
      </SceneErrorBoundary>

      <PortalBeam
        origin={TOWN_FALLBACK_TIP}
        originRef={gunTipRef}
        target={TOWN_PORTAL_POS}
        visible={townBeamVisible}
        progress={townBeamProgress}
      />

      <DimensionalPortal
        position={TOWN_PORTAL_POS}
        rotation={[0, 0, 0]}
        radius={1.55}
        openProgress={townPortalOpen}
        active={townPortalActive}
      />

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.06}
        minDistance={5}
        maxDistance={68}
        maxPolarAngle={Math.PI / 2.22}
        minPolarAngle={0.18}
        panSpeed={0.85}
      />
    </group>
  );
}

export function SteigerWorldCanvas({
  introPhase,
  isNight,
  buildings,
  selectedBuildingId,
  hoveredBuildingId,
  neoGesture,
  cameraGoal,
  onSelectBuilding,
  onHoverBuilding,
  onSelectNeo,
  onModelReady,
}: SteigerWorldCanvasProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const inTown = introPhase === 'town';

  return (
    <div className="relative w-full h-full">
      <Canvas
        shadows="percentage"
        dpr={[1, 2]}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        camera={{ position: [0, 1.35, 3.8], fov: DEFAULT_FOV, near: 0.1, far: 180 }}
      >
        {inTown ? (
          <TownStage
            isNight={isNight}
            buildings={buildings}
            selectedBuildingId={selectedBuildingId}
            hoveredBuildingId={hoveredBuildingId}
            neoGesture={neoGesture}
            cameraGoal={cameraGoal}
            overlayRef={overlayRef}
            onSelectBuilding={onSelectBuilding}
            onHoverBuilding={onHoverBuilding}
            onSelectNeo={onSelectNeo}
            onModelReady={onModelReady}
          />
        ) : (
          <IntroStage introPhase={introPhase} onModelReady={onModelReady} />
        )}
      </Canvas>

      {/* Dedicated overlay layer for Drei <Html portal={overlayRef}> labels */}
      <div
        ref={overlayRef}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 10 }}
      />
    </div>
  );
}
