'use client';

import { AnimatePresence, motion } from 'motion/react';

export type IntroPhase = 'greeting' | 'portal' | 'warping' | 'town';

interface IntroOverlayProps {
  phase: IntroPhase;
  onSkip: () => void;
}

const SPRING = { type: 'spring' as const, bounce: 0, duration: 0.35 };

export function IntroOverlay({ phase, onSkip }: IntroOverlayProps) {
  const isVisible = phase !== 'town';
  const caption =
    phase === 'greeting'
      ? "Hi, I'm Neo."
      : phase === 'portal'
        ? 'Welcome to Steiger.Online.'
        : null;

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="intro-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-50 pointer-events-none select-none overflow-hidden"
          aria-live="polite"
        >
          {/* Dimensional emerald portal warp transition */}
          <AnimatePresence>
            {phase === 'warping' && (
              <motion.div
                key="portal-warp"
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 1, 1, 0] }}
                exit={{ opacity: 0 }}
                transition={{
                  duration: 1.05,
                  times: [0, 0.22, 0.68, 1],
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="fixed inset-0 flex items-center justify-center"
              >
                {/* Base emerald radial flash */}
                <motion.div
                  initial={{ scale: 0.12, opacity: 0.4 }}
                  animate={{ scale: 3.4, opacity: [0.4, 1, 0.95, 0] }}
                  transition={{
                    duration: 1.02,
                    times: [0, 0.3, 0.68, 1],
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="absolute w-[72vmax] h-[72vmax] rounded-full will-change-transform"
                  style={{
                    background:
                      'radial-gradient(circle, #ecfccb 0%, #84cc16 20%, #22c55e 42%, #059669 64%, rgba(6, 78, 59, 0.92) 82%, transparent 100%)',
                  }}
                />

                {/* Swirling conic emerald rings */}
                <motion.div
                  initial={{ scale: 0.2, rotate: -40, opacity: 0 }}
                  animate={{
                    scale: 2.9,
                    rotate: 170,
                    opacity: [0, 0.88, 0.65, 0],
                  }}
                  transition={{
                    duration: 1.0,
                    times: [0, 0.26, 0.64, 1],
                    ease: [0.2, 0.9, 0.3, 1],
                  }}
                  className="absolute w-[64vmax] h-[64vmax] rounded-full will-change-transform"
                  style={{
                    background:
                      'conic-gradient(from 0deg, rgba(163, 230, 53, 0.85), rgba(16, 185, 129, 0.15), rgba(190, 242, 100, 0.9), rgba(5, 150, 105, 0.2), rgba(74, 222, 128, 0.85), rgba(6, 95, 70, 0.15), rgba(163, 230, 53, 0.85))',
                    maskImage:
                      'radial-gradient(circle, transparent 10%, black 34%, black 68%, transparent 100%)',
                    WebkitMaskImage:
                      'radial-gradient(circle, transparent 10%, black 34%, black 68%, transparent 100%)',
                  }}
                />

                {/* Crisp expanding vignette iris */}
                <motion.div
                  initial={{ scale: 0.35, opacity: 0.8 }}
                  animate={{ scale: 2.6, opacity: [0.8, 0.9, 0] }}
                  transition={{ duration: 1.0, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute w-[52vmax] h-[52vmax] rounded-full will-change-transform"
                  style={{
                    boxShadow:
                      '0 0 0 28vmax rgba(4, 47, 36, 0.72), inset 0 0 60px 20px rgba(217, 249, 157, 0.85)',
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>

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
  );
}
