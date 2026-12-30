'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

export type IntroPhase = 'greeting' | 'portal' | 'warping' | 'town';

interface IntroOverlayProps {
  phase: IntroPhase;
  onSkip: () => void;
}

const SPRING = { type: 'spring' as const, bounce: 0, duration: 0.35 };

export function IntroOverlay({ phase, onSkip }: IntroOverlayProps) {
  const isVisible = phase !== 'town';
  const prevPhaseRef = useRef<IntroPhase>(phase);
  const [warpFadeOut, setWarpFadeOut] = useState(false);

  // Hold the pure GPU-composited emerald iris across the warping -> town handoff,
  // then softly fade 1 -> 0 over the first 450ms of town arrival.
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = phase;

    if (phase === 'warping') {
      setWarpFadeOut(false);
      return;
    }

    if (phase === 'town' && prev === 'warping') {
      setWarpFadeOut(true);
      const timer = window.setTimeout(() => {
        setWarpFadeOut(false);
      }, 450);
      return () => window.clearTimeout(timer);
    }

    setWarpFadeOut(false);
  }, [phase]);

  const showWarpFlash = phase === 'warping' || warpFadeOut;
  const isFadingOut = phase === 'town' && warpFadeOut;

  const caption =
    phase === 'greeting'
      ? "Hi, I'm Neo."
      : phase === 'portal'
        ? 'Welcome to Steiger.Online.'
        : null;

  return (
    <>
      {/* Pure GPU-composited portal warp iris (transform + opacity ONLY) */}
      <AnimatePresence>
        {showWarpFlash && (
          <motion.div
            key="portal-warp-flash"
            initial={{ opacity: 0 }}
            animate={{ opacity: isFadingOut ? 0 : 1 }}
            exit={{ opacity: 0 }}
            transition={
              isFadingOut
                ? { duration: 0.45, ease: [0.22, 1, 0.36, 1] }
                : { duration: 0.88, ease: [0.42, 0, 0.85, 1] }
            }
            className="fixed inset-0 z-[52] pointer-events-none select-none overflow-hidden flex items-center justify-center will-change-[opacity]"
            aria-hidden="true"
          >
            {/* Full-viewport emerald wash (pure opacity, no filter/shadow) */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: isFadingOut ? 0 : 0.94 }}
              transition={
                isFadingOut
                  ? { duration: 0.45, ease: [0.22, 1, 0.36, 1] }
                  : { duration: 0.92, ease: [0.45, 0, 0.88, 1] }
              }
              className="absolute inset-0 will-change-[opacity]"
              style={{
                background:
                  'radial-gradient(circle at center, #ecfccb 0%, #84cc16 26%, #10b981 56%, #064e3b 100%)',
              }}
            />

            {/* Expanding emerald radial iris */}
            <motion.div
              initial={{ scale: 0.14, opacity: 0.45 }}
              animate={
                isFadingOut
                  ? { scale: 3.6, opacity: 0 }
                  : { scale: 3.25, opacity: 1 }
              }
              transition={
                isFadingOut
                  ? { duration: 0.45, ease: [0.22, 1, 0.36, 1] }
                  : { duration: 1.08, ease: [0.22, 0.61, 0.36, 1] }
              }
              className="absolute w-[74vmax] h-[74vmax] rounded-full will-change-[transform,opacity]"
              style={{
                background:
                  'radial-gradient(circle, #f7fee7 0%, #bef264 22%, #22c55e 46%, #059669 70%, rgba(4, 47, 36, 0.95) 88%, transparent 100%)',
              }}
            />

            {/* Swirling conic emerald vortex rings */}
            <motion.div
              initial={{ scale: 0.22, rotate: -42, opacity: 0 }}
              animate={
                isFadingOut
                  ? { scale: 3.15, rotate: 210, opacity: 0 }
                  : { scale: 2.85, rotate: 168, opacity: 0.9 }
              }
              transition={
                isFadingOut
                  ? { duration: 0.45, ease: [0.22, 1, 0.36, 1] }
                  : { duration: 1.06, ease: [0.2, 0.85, 0.3, 1] }
              }
              className="absolute w-[66vmax] h-[66vmax] rounded-full will-change-[transform,opacity]"
              style={{
                background:
                  'conic-gradient(from 0deg, rgba(190, 242, 100, 0.9), rgba(16, 185, 129, 0.14), rgba(217, 249, 157, 0.92), rgba(5, 150, 105, 0.18), rgba(74, 222, 128, 0.86), rgba(6, 95, 70, 0.16), rgba(190, 242, 100, 0.9))',
                maskImage:
                  'radial-gradient(circle, transparent 10%, black 34%, black 68%, transparent 100%)',
                WebkitMaskImage:
                  'radial-gradient(circle, transparent 10%, black 34%, black 68%, transparent 100%)',
              }}
            />

            {/* Luminous lime-white core bloom (pure transform + opacity, zero box-shadow) */}
            <motion.div
              initial={{ scale: 0.08, opacity: 0 }}
              animate={
                isFadingOut
                  ? { scale: 3.0, opacity: 0 }
                  : { scale: 2.5, opacity: 0.95 }
              }
              transition={
                isFadingOut
                  ? { duration: 0.42, ease: [0.22, 1, 0.36, 1] }
                  : { duration: 1.02, ease: [0.42, 0, 0.72, 1] }
              }
              className="absolute w-[48vmax] h-[48vmax] rounded-full will-change-[transform,opacity]"
              style={{
                background:
                  'radial-gradient(circle, #ffffff 0%, #ecfccb 24%, #bef264 44%, rgba(34, 197, 94, 0.35) 66%, transparent 82%)',
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Intro chrome: Skip button + floating caption pill */}
      <AnimatePresence>
        {isVisible && (
          <motion.div
            key="intro-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-50 pointer-events-none select-none overflow-hidden"
            aria-live="polite"
          >
            {/* Top-right Skip button */}
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={SPRING}
              className="fixed top-5 right-5 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pointer-events-auto"
            >
              <button
                type="button"
                onClick={onSkip}
                className="tactile-press min-h-[44px] min-w-[44px] px-4 rounded-full bg-[#0f172a]/72 backdrop-blur-xl border border-white/15 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.55),inset_0_0.5px_0_rgba(255,255,255,0.18)] text-[14px] font-medium tracking-[-0.01em] text-[#f4f6f9] hover:bg-[#1e293b]/82 hover:border-white/25 cursor-pointer active:scale-[0.97] transition-[transform,background-color,border-color] duration-150 ease-out"
              >
                Skip
              </button>
            </motion.div>

            {/* Bottom-center floating caption pill */}
            <div className="fixed bottom-8 left-1/2 -translate-x-1/2 pb-[env(safe-area-inset-bottom)] flex justify-center w-full px-4">
              <AnimatePresence mode="wait">
                {caption && (
                  <motion.div
                    key={phase}
                    initial={{ opacity: 0, y: 12, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.98 }}
                    transition={SPRING}
                    className="flex items-center gap-2.5 bg-[#0f172a]/72 backdrop-blur-xl border border-white/15 px-5 py-3 rounded-full text-[15px] sm:text-[16px] font-medium tracking-[-0.015em] text-[#f4f6f9] shadow-[0_16px_40px_-12px_rgba(0,0,0,0.6),inset_0_0.5px_0_rgba(255,255,255,0.18)]"
                  >
                    <span
                      className="w-2 h-2 rounded-full bg-[#10b981] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{caption}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
