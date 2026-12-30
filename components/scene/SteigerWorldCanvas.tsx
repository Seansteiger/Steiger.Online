'use client';

import React, { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, OrbitControls } from '@react-three/drei';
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
  texturesWarm: boolean;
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
const WARP_FOV = 74;
const TOWN_ARRIVAL_POS: [number, number, number] = [0, 17, 25];
const TOWN_ARRIVAL_TARGET: [number, number, number] = [0, 0.5, -1];
const TOWN_ARRIVAL_FOV = 54;

const INTRO_BG_HEX = '#090d14';
const DAY_HORIZON_HEX = '#dde8f0';
const NIGHT_HORIZON_HEX = '#131c31';

const _warpEndPos = new THREE.Vector3(
  INTRO_PORTAL_POS[0],
  INTRO_PORTAL_POS[1],
  INTRO_PORTAL_POS[2] + 0.08,
);
const _warpEndLook = new THREE.Vector3(
  INTRO_PORTAL_POS[0],
  INTRO_PORTAL_POS[1],
  INTRO_PORTAL_POS[2] - 1.4,
);

function smootherstep(u: number): number {
  const t = THREE.MathUtils.clamp(u, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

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
  active: boolean;
  onModelReady: () => void;
}

function IntroStage({ introPhase, active, onModelReady }: IntroStageProps) {
  const { camera, size } = useThree();
  const neoWrapRef = useRef<THREE.Group>(null);
  const gunTipRef = useRef(new THREE.Vector3(...INTRO_FALLBACK_TIP));
  const lookTargetRef = useRef(new THREE.Vector3(0, 1.04, 0));
  const desiredPosRef = useRef(new THREE.Vector3(0.16, 1.32, 3.85));
  const desiredLookRef = useRef(new THREE.Vector3(0.28, 1.16, 0.15));

  // Snapshot pose at phase entry so warping accelerates smoothly with zero jump
  const warpStartPosRef = useRef(new THREE.Vector3(0.28, 1.34, 4.01));
  const warpStartLookRef = useRef(new THREE.Vector3(0.28, 1.16, 0.15));
  const warpStartFovRef = useRef(DEFAULT_FOV);
  const warpCapturedRef = useRef(false);

  // Drive portal & beam 100% through mutable refs — ZERO React setState in useFrame
  const portalOpenRef = useRef(0);
  const beamVisibleRef = useRef(false);
  const beamProgressRef = useRef(0);

  const phaseStartRef = useRef<number | null>(null);
  const wasActiveRef = useRef(false);

  // Reset local choreography refs whenever intro phase transitions
  useEffect(() => {
    phaseStartRef.current = null;
    warpCapturedRef.current = false;

    if (introPhase === 'greeting') {
      portalOpenRef.current = 0;
      beamVisibleRef.current = false;
      beamProgressRef.current = 0;
    } else if (introPhase === 'portal') {
      portalOpenRef.current = 0;
      beamVisibleRef.current = false;
      beamProgressRef.current = 0;
    } else if (introPhase === 'warping') {
      portalOpenRef.current = 1;
      beamVisibleRef.current = false;
      beamProgressRef.current = 0;
    }
  }, [introPhase]);

  useFrame((state, delta) => {
    if (!active) {
      wasActiveRef.current = false;
      return;
    }

    const dt = Math.min(delta, 0.033);
    const t = state.clock.elapsedTime;
    const perspCam = camera as THREE.PerspectiveCamera;

    const isMobile = size.width < 640;
    const aspect = size.width / Math.max(size.height, 1);
    const baseZ = isMobile
      ? THREE.MathUtils.clamp(3.85 * (1.12 / Math.max(aspect, 0.56)), 5.0, 6.6)
      : 3.85;
    const baseX = isMobile ? 0.25 : 0.16;
    const greetLookX = isMobile ? 0.1 : -0.1;

    // On initial entry or Replay Intro, snap cleanly to the opening greeting pose
    if (!wasActiveRef.current) {
      wasActiveRef.current = true;
      phaseStartRef.current = t;
      warpCapturedRef.current = false;

      if (introPhase === 'greeting') {
        camera.position.set(baseX, 1.32, baseZ + 0.35);
        lookTargetRef.current.set(greetLookX, 1.04, 0);
        camera.lookAt(lookTargetRef.current);
        perspCam.fov = DEFAULT_FOV;
        perspCam.updateProjectionMatrix();
        if (neoWrapRef.current) {
          neoWrapRef.current.rotation.y = INTRO_NEO_ROT[1];
        }
      }
    }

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

    if (introPhase === 'greeting') {
      // Smooth continuous C² ease (quintic smootherstep) push-in: zero jerky damping start
      const greetEase = smootherstep(elapsed / 2.5);
      const greetZ = baseZ + 0.35 * (1 - greetEase);

      camera.position.set(baseX, 1.32, greetZ);
      lookTargetRef.current.set(greetLookX, 1.04, 0);
      camera.lookAt(lookTargetRef.current);

      if (Math.abs(perspCam.fov - DEFAULT_FOV) > 0.05) {
        perspCam.fov = THREE.MathUtils.damp(perspCam.fov, DEFAULT_FOV, 6, dt);
        perspCam.updateProjectionMatrix();
      }
    } else if (introPhase === 'portal') {
      // Gentle pan/frame shift balancing Neo + glowing 3D Portal Gun + swirling emerald portal
      desiredPosRef.current.set(
        isMobile ? 0.34 : 0.28,
        1.34,
        baseZ + (isMobile ? 0.25 : 0.16),
      );
      desiredLookRef.current.set(0.28, 1.16, 0.15);

      camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredPosRef.current.x, 4.0, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredPosRef.current.y, 4.0, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredPosRef.current.z, 4.0, dt);
      lookTargetRef.current.x = THREE.MathUtils.damp(lookTargetRef.current.x, desiredLookRef.current.x, 4.0, dt);
      lookTargetRef.current.y = THREE.MathUtils.damp(lookTargetRef.current.y, desiredLookRef.current.y, 4.0, dt);
      lookTargetRef.current.z = THREE.MathUtils.damp(lookTargetRef.current.z, desiredLookRef.current.z, 4.0, dt);
      camera.lookAt(lookTargetRef.current);

      if (Math.abs(perspCam.fov - DEFAULT_FOV) > 0.05) {
        perspCam.fov = THREE.MathUtils.damp(perspCam.fov, DEFAULT_FOV, 6, dt);
        perspCam.updateProjectionMatrix();
      }

      // Beam fires cleanly 0.55s–1.55s straight out of Neo's portal gun nozzle (refs only)
      if (elapsed >= 0.55 && elapsed < 1.55) {
        beamVisibleRef.current = true;
        beamProgressRef.current = THREE.MathUtils.clamp((elapsed - 0.55) / 1.0, 0, 1);
      } else {
        beamVisibleRef.current = false;
        beamProgressRef.current = elapsed >= 1.55 ? 1 : 0;
      }

      // DimensionalPortal tears open smoothly starting at 0.65s over 0.75s (refs only)
      if (elapsed >= 0.65) {
        const rawOpen = THREE.MathUtils.clamp((elapsed - 0.65) / 0.75, 0, 1);
        portalOpenRef.current = 1 - Math.pow(1 - rawOpen, 3);
      } else {
        portalOpenRef.current = 0;
      }
    } else if (introPhase === 'warping') {
      if (!warpCapturedRef.current) {
        warpCapturedRef.current = true;
        warpStartPosRef.current.copy(camera.position);
        warpStartLookRef.current.copy(lookTargetRef.current);
        warpStartFovRef.current = perspCam.fov;
      }

      // Smooth power ease-in acceleration (t^2.6) straight through [1.18, 1.38, 0.45] with FOV 42 -> 74
      const u = THREE.MathUtils.clamp(elapsed / 1.1, 0, 1);
      const easeIn = Math.pow(u, 2.6);

      camera.position.lerpVectors(warpStartPosRef.current, _warpEndPos, easeIn);
      lookTargetRef.current.lerpVectors(warpStartLookRef.current, _warpEndLook, easeIn);
      camera.lookAt(lookTargetRef.current);

      perspCam.fov = THREE.MathUtils.lerp(warpStartFovRef.current, WARP_FOV, easeIn);
      perspCam.updateProjectionMatrix();

      portalOpenRef.current = 1;
      beamVisibleRef.current = false;
    }
  });

  const neoGesture: NeoGesture = introPhase === 'greeting' ? 'Wave' : 'PortalShoot';

  return (
    <group name="intro-studio-stage">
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
      <IntroTechLab active={active} />

      {/* Neo standing on the left of frame (casts real-time directional shadow onto floor) */}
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

      {/* Portal beam shooting live straight out of Neo's portal gun nozzle via refs */}
      <PortalBeam
        origin={INTRO_FALLBACK_TIP}
        originRef={gunTipRef}
        target={INTRO_PORTAL_POS}
        visibleRef={beamVisibleRef}
        progressRef={beamProgressRef}
      />

      {/* Swirling Rick-style emerald dimensional portal driven 100% by ref */}
      <DimensionalPortal
        position={INTRO_PORTAL_POS}
        rotation={[0, -0.22, 0]}
        radius={1.18}
        openProgressRef={portalOpenRef}
        active={active && (introPhase === 'portal' || introPhase === 'warping')}
      />
    </group>
  );
}

interface TownStageProps {
  active: boolean;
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
}

function TownStage({
  active,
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
}: TownStageProps) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const townNeoWrapRef = useRef<THREE.Group>(null);
  const gunTipRef = useRef(new THREE.Vector3(...TOWN_FALLBACK_TIP));

  const activeGoalRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    lambda: number;
  } | null>(null);
  const lastGoalIdRef = useRef<number | null>(null);
  const arrivalSetupDoneRef = useRef(false);

  // Town portal & beam driven 100% through mutable refs — ZERO setState in useFrame
  const townPortalOpenRef = useRef(0);
  const townBeamVisibleRef = useRef(false);
  const townBeamProgressRef = useRef(0);
  const shotStartRef = useRef<number | null>(null);

  // On exact warping -> town reveal, launch velocity-matched arrival glide
  useLayoutEffect(() => {
    if (!active) {
      arrivalSetupDoneRef.current = false;
      activeGoalRef.current = null;
      return;
    }

    if (arrivalSetupDoneRef.current) return;
    arrivalSetupDoneRef.current = true;

    const perspCam = camera as THREE.PerspectiveCamera;
    perspCam.fov = TOWN_ARRIVAL_FOV;
    perspCam.updateProjectionMatrix();

    camera.position.set(...TOWN_ARRIVAL_POS);
    if (controlsRef.current) {
      controlsRef.current.target.set(...TOWN_ARRIVAL_TARGET);
      controlsRef.current.update();
    } else {
      camera.lookAt(...TOWN_ARRIVAL_TARGET);
    }

    activeGoalRef.current = {
      pos: new THREE.Vector3(...TOWN_OVERVIEW_CAMERA.position),
      target: new THREE.Vector3(...TOWN_OVERVIEW_CAMERA.target),
      lambda: 3.4,
    };
  }, [active, camera]);

  // Ensure OrbitControls target matches arrival look point as soon as it mounts
  useEffect(() => {
    if (!active) return;
    const controls = controlsRef.current;
    if (!controls) return;

    if (activeGoalRef.current && activeGoalRef.current.lambda === 3.4) {
      controls.target.set(...TOWN_ARRIVAL_TARGET);
      controls.update();
    }

    // Cancel any active fly-to / arrival glide immediately when user interacts
    const handleStart = () => {
      activeGoalRef.current = null;
    };
    controls.addEventListener('start', handleStart);
    return () => {
      controls.removeEventListener('start', handleStart);
    };
  }, [active]);

  // Apply new fly-to goal when cameraGoal prop updates
  useEffect(() => {
    if (!cameraGoal) return;
    if (lastGoalIdRef.current === cameraGoal.id) return;
    lastGoalIdRef.current = cameraGoal.id;
    activeGoalRef.current = {
      pos: new THREE.Vector3(...cameraGoal.position),
      target: new THREE.Vector3(...cameraGoal.target),
      lambda: 5.2,
    };
  }, [cameraGoal]);

  // Reset temporary town portal & beam refs when Neo changes gesture
  useEffect(() => {
    shotStartRef.current = null;
    townBeamVisibleRef.current = false;
    townBeamProgressRef.current = 0;
    townPortalOpenRef.current = 0;
  }, [neoGesture]);

  useFrame((state, delta) => {
    if (!active) return;

    const dt = Math.min(delta, 0.033);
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

    // Smoothly decelerate arrival FOV (54 -> 42) or keep settled at crisp 42
    if (Math.abs(perspCam.fov - DEFAULT_FOV) > 0.04) {
      perspCam.fov = THREE.MathUtils.damp(perspCam.fov, DEFAULT_FOV, 3.4, dt);
      perspCam.updateProjectionMatrix();
    } else if (perspCam.fov !== DEFAULT_FOV) {
      perspCam.fov = DEFAULT_FOV;
      perspCam.updateProjectionMatrix();
    }

    // Smooth interruptible camera arrival glide & building fly-to
    const goal = activeGoalRef.current;
    const controls = controlsRef.current;
    if (goal && controls) {
      const lambda = goal.lambda;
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

    // Drive temporary town portal + live muzzle-tracked beam strictly via refs
    if (neoGesture === 'PortalShoot') {
      if (shotStartRef.current === null) {
        shotStartRef.current = t;
      }
      const elapsed = t - shotStartRef.current;

      if (elapsed >= 0.42 && elapsed < 1.32) {
        townBeamVisibleRef.current = true;
        townBeamProgressRef.current = THREE.MathUtils.clamp((elapsed - 0.42) / 0.85, 0, 1);
      } else {
        townBeamVisibleRef.current = false;
        townBeamProgressRef.current = elapsed >= 1.32 ? 1 : 0;
      }

      if (elapsed >= 0.52 && elapsed < 2.85) {
        const rawOpen = THREE.MathUtils.clamp((elapsed - 0.52) / 0.48, 0, 1);
        townPortalOpenRef.current = 1 - Math.pow(1 - rawOpen, 3);
      } else {
        townPortalOpenRef.current = 0;
      }
    }
  });

  return (
    <group name="town-world-stage">
      <TownEnvironment isNight={isNight} active={active} />

      <TownPortalPad position={TOWN_PAD_POS} active={active} isNight={isNight} />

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
              clickable={active}
              onSelect={onSelectNeo}
              gunTipRef={gunTipRef}
              enableHeadLook={active && neoGesture === 'Idle'}
            />
          </group>
        </Suspense>
      </SceneErrorBoundary>

      <PortalBeam
        origin={TOWN_FALLBACK_TIP}
        originRef={gunTipRef}
        target={TOWN_PORTAL_POS}
        visibleRef={townBeamVisibleRef}
        progressRef={townBeamProgressRef}
      />

      <DimensionalPortal
        position={TOWN_PORTAL_POS}
        rotation={[0, 0, 0]}
        radius={1.55}
        openProgressRef={townPortalOpenRef}
        active={active && neoGesture === 'PortalShoot'}
      />

      {active && (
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
      )}
    </group>
  );
}

interface StageSyncAndPrewarmProps {
  inTown: boolean;
  mountTown: boolean;
  isNight: boolean;
  introGroupRef: React.RefObject<THREE.Group | null>;
  townGroupRef: React.RefObject<THREE.Group | null>;
}

/**
 * Keeps scene.background, scene.fog, and scene.environment cleanly isolated
 * between the dark intro studio and the sunlit/night town while both stages
 * stay resident in GPU memory. Also executes one off-peak gl.compile() and
 * staggered gl.initTexture() uploads during the intro greeting so portal entry
 * has 0ms shader/texture hitch.
 */
function StageSyncAndPrewarm({
  inTown,
  mountTown,
  isNight,
  introGroupRef,
  townGroupRef,
}: StageSyncAndPrewarmProps) {
  const { gl, scene, camera } = useThree();

  const introBg = useMemo(() => new THREE.Color(INTRO_BG_HEX), []);
  const introFog = useMemo(() => new THREE.Fog(INTRO_BG_HEX, 9.5, 22), []);
  const townBg = useMemo(() => new THREE.Color(DAY_HORIZON_HEX), []);
  const townFog = useMemo(() => new THREE.Fog(DAY_HORIZON_HEX, 44, 118), []);
  const dayHorizon = useMemo(() => new THREE.Color(DAY_HORIZON_HEX), []);
  const nightHorizon = useMemo(() => new THREE.Color(NIGHT_HORIZON_HEX), []);

  const introEnvRef = useRef<THREE.Texture | null>(null);
  const townEnvRef = useRef<THREE.Texture | null>(null);
  const precompiledRef = useRef(false);

  // Immediately enforce correct background/fog/environment before paint on mount & stage flip
  useLayoutEffect(() => {
    if (!inTown) {
      if (mountTown && scene.environment && scene.environment !== introEnvRef.current) {
        townEnvRef.current = scene.environment;
      }
      scene.background = introBg;
      scene.fog = introFog;
      if (introEnvRef.current) {
        scene.environment = introEnvRef.current;
      }
    } else {
      const targetColor = isNight ? nightHorizon : dayHorizon;
      townBg.copy(targetColor);
      townFog.color.copy(targetColor);
      scene.background = townBg;
      scene.fog = townFog;
      if (townEnvRef.current) {
        scene.environment = townEnvRef.current;
      }
    }
  }, [inTown, mountTown, isNight, scene, introBg, introFog, townBg, townFog, dayHorizon, nightHorizon]);

  // Runs AFTER both IntroStage & TownStage useFrames: preserves crisp atmosphere & PMREM isolation
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.033);

    if (!mountTown) {
      if (scene.environment) {
        introEnvRef.current = scene.environment;
      }
      scene.background = introBg;
      scene.fog = introFog;
      return;
    }

    if (!inTown) {
      if (scene.environment && scene.environment !== introEnvRef.current) {
        townEnvRef.current = scene.environment;
        if (introEnvRef.current) {
          scene.environment = introEnvRef.current;
        }
      }
      if (scene.background !== introBg) scene.background = introBg;
      if (scene.fog !== introFog) scene.fog = introFog;
    } else {
      if (townEnvRef.current && scene.environment === introEnvRef.current) {
        scene.environment = townEnvRef.current;
      } else if (scene.environment && scene.environment !== introEnvRef.current) {
        townEnvRef.current = scene.environment;
      }
      if (scene.background !== townBg) scene.background = townBg;
      if (scene.fog !== townFog) scene.fog = townFog;

      const lerpSpeed = 1 - Math.exp(-4.2 * dt);
      const targetColor = isNight ? nightHorizon : dayHorizon;
      townBg.lerp(targetColor, lerpSpeed);
      townFog.color.lerp(targetColor, lerpSpeed);
    }
  });

  // Off-peak single gl.compile(scene, camera) + staggered VRAM texture upload right after TownStage mounts hidden
  useEffect(() => {
    if (!mountTown || inTown || precompiledRef.current) return;

    let cancelled = false;
    let rafId = 0;
    const textureQueue: THREE.Texture[] = [];
    const seen = new Set<string>();

    const pushTex = (tex: unknown) => {
      if (tex instanceof THREE.Texture && !seen.has(tex.uuid)) {
        seen.add(tex.uuid);
        textureQueue.push(tex);
      }
    };

    const uploadBatch = () => {
      if (cancelled || textureQueue.length === 0) return;
      if (typeof gl.initTexture === 'function') {
        const batchSize = 2;
        for (let i = 0; i < batchSize && textureQueue.length > 0; i++) {
          const tex = textureQueue.shift()!;
          try {
            gl.initTexture(tex);
          } catch {
            // Safe fallback if a texture was disposed
          }
        }
      }
      if (textureQueue.length > 0 && !cancelled) {
        rafId = window.requestAnimationFrame(uploadBatch);
      }
    };

    // Wait one animation frame so all TownStage child meshes & materials are committed
    rafId = window.requestAnimationFrame(() => {
      if (cancelled || precompiledRef.current) return;
      const townGroup = townGroupRef.current;
      const introGroup = introGroupRef.current;
      if (!townGroup) return;

      precompiledRef.current = true;

      const prevTownVis = townGroup.visible;
      const prevIntroVis = introGroup ? introGroup.visible : true;
      const prevEnv = scene.environment;
      const prevBg = scene.background;
      const prevFog = scene.fog;

      try {
        // Three.js gl.compile skips invisible objects; flip synchronously inside rAF before paint
        townGroup.visible = true;
        if (introGroup) introGroup.visible = false;
        if (townEnvRef.current) scene.environment = townEnvRef.current;
        gl.compile(scene, camera);
      } catch (err) {
        console.warn('Town shader precompile skipped:', err);
      } finally {
        townGroup.visible = prevTownVis;
        if (introGroup) introGroup.visible = prevIntroVis;
        scene.environment = prevEnv;
        scene.background = prevBg;
        scene.fog = prevFog;
      }

      // Queue unique PBR & material textures for staggered GPU upload (2 textures/frame)
      townGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const m = mat as THREE.MeshStandardMaterial;
          pushTex(m.map);
          pushTex(m.bumpMap);
          pushTex(m.roughnessMap);
          pushTex(m.normalMap);
          pushTex(m.emissiveMap);
          pushTex(m.alphaMap);
        }
      });

      if (textureQueue.length > 0 && !cancelled) {
        rafId = window.requestAnimationFrame(uploadBatch);
      }
    });

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [mountTown, inTown, gl, scene, camera, introGroupRef, townGroupRef]);

  return null;
}

export function SteigerWorldCanvas({
  introPhase,
  texturesWarm,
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
  const introGroupRef = useRef<THREE.Group | null>(null);
  const townGroupRef = useRef<THREE.Group | null>(null);

  const inTown = introPhase === 'town';
  const mountTown = texturesWarm || inTown;

  return (
    <div className="relative w-full h-full">
      <Canvas
        shadows="percentage"
        dpr={[1, 1.5]}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        camera={{ position: [0.16, 1.32, 4.2], fov: DEFAULT_FOV, near: 0.1, far: 180 }}
      >
        <group ref={introGroupRef} visible={!inTown}>
          <IntroStage
            introPhase={introPhase}
            active={!inTown}
            onModelReady={onModelReady}
          />
        </group>

        {mountTown && (
          <group ref={townGroupRef} visible={inTown}>
            <TownStage
              active={inTown}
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
            />
          </group>
        )}

        <StageSyncAndPrewarm
          inTown={inTown}
          mountTown={mountTown}
          isNight={isNight}
          introGroupRef={introGroupRef}
          townGroupRef={townGroupRef}
        />
      </Canvas>

      {/* Dedicated overlay layer for Drei <Html portal={overlayRef}> labels (hidden during intro) */}
      <div
        ref={overlayRef}
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 10,
          opacity: inTown ? 1 : 0,
          visibility: inTown ? 'visible' : 'hidden',
          transition: 'opacity 320ms ease-out',
        }}
      />
    </div>
  );
}
