'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  NEO_FOCUS_CAMERA,
  TOWN_BUILDINGS,
  TOWN_OVERVIEW_CAMERA,
  type TownBuilding,
} from '@/lib/townData';
import {
  playClick,
  playGestureChime,
  playPortalOpen,
  playPortalWarp,
  setSoundEnabled as setGlobalSoundEnabled,
} from '@/lib/soundEffects';
import {
  SteigerWorldCanvas,
  type CameraGoal,
} from '@/components/scene/SteigerWorldCanvas';
import { IntroOverlay, type IntroPhase } from '@/components/ui/IntroOverlay';
import { FloatingDock } from '@/components/ui/FloatingDock';
import { NeoGestureBar, type NeoGesture } from '@/components/ui/NeoGestureBar';
import { ProjectsMenu } from '@/components/ui/ProjectsMenu';
import { ProjectComputerModal } from '@/components/ui/ProjectComputerModal';

export function SteigerTownApp() {
  const [modelReady, setModelReady] = useState(false);
  const [introPhase, setIntroPhase] = useState<IntroPhase>('greeting');
  const [introRunId, setIntroRunId] = useState(0);

  const [isNight, setIsNight] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [neoBarOpen, setNeoBarOpen] = useState(false);
  const [neoGesture, setNeoGesture] = useState<NeoGesture>('Idle');

  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const [hoveredBuildingId, setHoveredBuildingId] = useState<string | null>(null);
  const [activeModalBuilding, setActiveModalBuilding] = useState<TownBuilding | null>(null);
  const [cameraGoal, setCameraGoal] = useState<CameraGoal | null>(null);

  const goalCounterRef = useRef(0);
  const introTimersRef = useRef<number[]>([]);
  const modalTimerRef = useRef<number | null>(null);
  const gestureTimersRef = useRef<number[]>([]);

  const clearIntroTimers = useCallback(() => {
    introTimersRef.current.forEach((id) => window.clearTimeout(id));
    introTimersRef.current = [];
  }, []);

  const clearGestureTimers = useCallback(() => {
    gestureTimersRef.current.forEach((id) => window.clearTimeout(id));
    gestureTimersRef.current = [];
  }, []);

  const clearModalTimer = useCallback(() => {
    if (modalTimerRef.current !== null) {
      window.clearTimeout(modalTimerRef.current);
      modalTimerRef.current = null;
    }
  }, []);

  const pushCameraGoal = useCallback(
    (position: [number, number, number], target: [number, number, number]) => {
      goalCounterRef.current += 1;
      setCameraGoal({ position, target, id: goalCounterRef.current });
    },
    [],
  );

  const handleModelReady = useCallback(() => {
    setModelReady(true);
  }, []);

  // Under-5-second Intro Choreography (starts cleanly AFTER neo.glb has loaded)
  useEffect(() => {
    if (!modelReady) return;
    if (introPhase === 'town') return;

    clearIntroTimers();

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setIntroPhase('greeting');
      introTimersRef.current.push(
        window.setTimeout(() => {
          setIntroPhase('town');
          setNeoGesture('Idle');
        }, 1600),
      );
      return clearIntroTimers;
    }

    setIntroPhase('greeting');

    introTimersRef.current.push(
      window.setTimeout(() => {
        setIntroPhase('portal');
      }, 1700),
      window.setTimeout(() => {
        playPortalOpen();
      }, 2150),
      window.setTimeout(() => {
        setIntroPhase('warping');
        playPortalWarp();
      }, 3500),
      window.setTimeout(() => {
        setIntroPhase('town');
        setNeoGesture('Idle');
      }, 4450),
    );

    return clearIntroTimers;
    // Intentionally keyed on modelReady + introRunId so internal phase changes don't reset timers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelReady, introRunId, clearIntroTimers]);

  // Clean up all timers on unmount
  useEffect(() => {
    return () => {
      clearIntroTimers();
      clearGestureTimers();
      clearModalTimer();
    };
  }, [clearIntroTimers, clearGestureTimers, clearModalTimer]);

  const handleSkipIntro = useCallback(() => {
    clearIntroTimers();
    setIntroPhase('town');
    setNeoGesture('Idle');
  }, [clearIntroTimers]);

  const handleReplayIntro = useCallback(() => {
    clearIntroTimers();
    clearGestureTimers();
    clearModalTimer();
    setProjectsOpen(false);
    setNeoBarOpen(false);
    setActiveModalBuilding(null);
    setSelectedBuildingId(null);
    setHoveredBuildingId(null);
    setCameraGoal(null);
    setNeoGesture('Idle');
    setIntroPhase('greeting');
    setIntroRunId((n) => n + 1);
  }, [clearIntroTimers, clearGestureTimers, clearModalTimer]);

  const handleSelectBuilding = useCallback(
    (buildingId: string) => {
      const building = TOWN_BUILDINGS.find((b) => b.id === buildingId);
      if (!building) return;

      playClick();
      clearModalTimer();
      setProjectsOpen(false);
      setNeoBarOpen(false);
      setSelectedBuildingId(building.id);
      pushCameraGoal(building.cameraOffset, building.lookAtOffset);

      modalTimerRef.current = window.setTimeout(() => {
        modalTimerRef.current = null;
        setActiveModalBuilding(building);
      }, 480);
    },
    [clearModalTimer, pushCameraGoal],
  );

  const handleCloseModal = useCallback(() => {
    clearModalTimer();
    setActiveModalBuilding(null);
    // Keep camera right in front of the building the user opened
  }, [clearModalTimer]);

  const handleToggleProjects = useCallback(() => {
    setNeoBarOpen(false);
    setProjectsOpen((prev) => !prev);
  }, []);

  const handleFocusNeo = useCallback(() => {
    setProjectsOpen(false);
    setSelectedBuildingId(null);
    setNeoBarOpen(true);
    pushCameraGoal(NEO_FOCUS_CAMERA.position, NEO_FOCUS_CAMERA.target);
    setNeoGesture((prev) => {
      if (prev === 'Idle') {
        playGestureChime();
        return 'Wave';
      }
      return prev;
    });
  }, [pushCameraGoal]);

  const handleSelectNeoInScene = useCallback(() => {
    playClick();
    handleFocusNeo();
  }, [handleFocusNeo]);

  const handleSelectGesture = useCallback(
    (gesture: NeoGesture) => {
      clearGestureTimers();
      setNeoGesture(gesture);

      if (gesture === 'PortalShoot') {
        gestureTimersRef.current.push(
          window.setTimeout(() => {
            playPortalOpen();
          }, 420),
          window.setTimeout(() => {
            setNeoGesture('Idle');
          }, 3200),
        );
      }
    },
    [clearGestureTimers],
  );

  const handleToggleNight = useCallback(() => {
    setIsNight((prev) => !prev);
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      setGlobalSoundEnabled(next);
      if (next) {
        playClick();
      }
      return next;
    });
  }, []);

  const handleResetView = useCallback(() => {
    setProjectsOpen(false);
    setNeoBarOpen(false);
    setSelectedBuildingId(null);
    pushCameraGoal(TOWN_OVERVIEW_CAMERA.position, TOWN_OVERVIEW_CAMERA.target);
  }, [pushCameraGoal]);

  const handleOpenHQ = useCallback(() => {
    handleSelectBuilding('steiger-hq');
  }, [handleSelectBuilding]);

  const inTown = introPhase === 'town';

  return (
    <div
      className={`relative w-full h-full overflow-hidden transition-colors duration-500 ${
        isNight && inTown ? 'bg-[#0b1220]' : 'bg-[#f3f2ee]'
      }`}
    >
      {/* Single continuous WebGL canvas spanning intro studio & 3D town */}
      <SteigerWorldCanvas
        introPhase={introPhase}
        isNight={isNight}
        buildings={TOWN_BUILDINGS}
        selectedBuildingId={selectedBuildingId}
        hoveredBuildingId={hoveredBuildingId}
        neoGesture={neoGesture}
        cameraGoal={cameraGoal}
        onSelectBuilding={handleSelectBuilding}
        onHoverBuilding={setHoveredBuildingId}
        onSelectNeo={handleSelectNeoInScene}
        onModelReady={handleModelReady}
      />

      {/* Intro captions, skip control, and emerald portal warp overlay */}
      <IntroOverlay phase={introPhase} onSkip={handleSkipIntro} />

      {/* Interactive Town Controls (revealed cleanly once inside town) */}
      {inTown && (
        <>
          <FloatingDock
            isNight={isNight}
            soundEnabled={soundEnabled}
            projectsOpen={projectsOpen}
            neoBarOpen={neoBarOpen}
            projectCount={TOWN_BUILDINGS.length}
            onToggleProjects={handleToggleProjects}
            onFocusNeo={handleFocusNeo}
            onToggleNight={handleToggleNight}
            onToggleSound={handleToggleSound}
            onResetView={handleResetView}
            onOpenHQ={handleOpenHQ}
          />

          <ProjectsMenu
            open={projectsOpen}
            buildings={TOWN_BUILDINGS}
            selectedId={selectedBuildingId}
            isNight={isNight}
            onSelectBuilding={handleSelectBuilding}
            onClose={() => setProjectsOpen(false)}
          />

          <NeoGestureBar
            open={neoBarOpen}
            activeGesture={neoGesture}
            isNight={isNight}
            onSelectGesture={handleSelectGesture}
            onReplayIntro={handleReplayIntro}
            onClose={() => setNeoBarOpen(false)}
          />
        </>
      )}

      {/* Browser-style Computer Modal for any clicked building / Steiger HQ */}
      <ProjectComputerModal
        building={activeModalBuilding}
        onClose={handleCloseModal}
      />

      {/* Clean minimal loading veil fading out the instant neo.glb is ready */}
      <AnimatePresence>
        {!modelReady && (
          <motion.div
            key="loading-veil"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-[60] bg-[#f3f2ee] flex flex-col items-center justify-center gap-4 select-none"
          >
            <p className="font-display text-[15px] font-medium tracking-[-0.015em] text-[#14171f]">
              Loading Steiger.Online...
            </p>
            <div className="w-[180px] h-[2.5px] rounded-full bg-[#14171f]/[0.09] overflow-hidden">
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: '200%' }}
                transition={{
                  repeat: Infinity,
                  duration: 1.2,
                  ease: 'easeInOut',
                }}
                className="h-full w-1/2 rounded-full bg-[#0f766e]"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
