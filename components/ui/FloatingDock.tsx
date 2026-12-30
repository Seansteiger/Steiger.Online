'use client';

import { motion } from 'motion/react';
import {
  Building2,
  Compass,
  Moon,
  Sun,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { playClick } from '@/lib/soundEffects';

interface FloatingDockProps {
  isNight: boolean;
  soundEnabled: boolean;
  projectsOpen: boolean;
  neoBarOpen: boolean;
  projectCount: number;
  onToggleProjects: () => void;
  onFocusNeo: () => void;
  onToggleNight: () => void;
  onToggleSound: () => void;
  onResetView: () => void;
  onOpenHQ?: () => void;
}

const SPRING = { type: 'spring' as const, bounce: 0, duration: 0.35 };

export function FloatingDock({
  isNight,
  soundEnabled,
  projectsOpen,
  neoBarOpen,
  projectCount,
  onToggleProjects,
  onFocusNeo,
  onToggleNight,
  onToggleSound,
  onResetView,
  onOpenHQ,
}: FloatingDockProps) {
  const glassClass = isNight ? 'apple-glass-dark' : 'apple-glass';
  const textPrimary = isNight ? 'text-[#f4f6f9]' : 'text-[#14171f]';
  const textMuted = isNight ? 'text-white/70' : 'text-[#525968]';
  const dividerColor = isNight ? 'bg-white/15' : 'bg-[#14171f]/12';
  const idleHover = isNight ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]';
  const activeSurface = isNight
    ? 'bg-white text-[#14171f]'
    : 'bg-[#14171f] text-white';

  const handleAction = (cb: () => void) => () => {
    playClick();
    cb();
  };

  return (
    <>
      {/* Minimal top-left brand wordmark pill */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING}
        className="fixed top-4 left-4 sm:top-5 sm:left-5 z-30 pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)]"
      >
        <button
          type="button"
          onClick={handleAction(onOpenHQ ?? onResetView)}
          aria-label="Steiger.Online"
          className={`${glassClass} tactile-press min-h-[44px] px-4 rounded-full flex items-center gap-2 ${textPrimary} ${idleHover} cursor-pointer active:scale-[0.97] transition-[transform,background-color] duration-150 ease-out`}
        >
          <span
            className="w-2 h-2 rounded-full bg-[#0f766e] shrink-0"
            aria-hidden="true"
          />
          <span className="font-display text-[14px] font-semibold tracking-[-0.02em]">
            Steiger.Online
          </span>
        </button>
      </motion.div>

      {/* Bottom-center floating translucent dock */}
      <motion.nav
        aria-label="Town controls"
        initial={{ opacity: 0, y: 20, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={SPRING}
        className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 pb-[env(safe-area-inset-bottom)] max-w-[calc(100vw-24px)]"
      >
        <div
          className={`${glassClass} rounded-[24px] p-1.5 flex items-center gap-1`}
        >
          {/* Projects toggle button with count badge */}
          <button
            type="button"
            onClick={handleAction(onToggleProjects)}
            aria-expanded={projectsOpen}
            aria-label={`Projects (${projectCount})`}
            className={`min-h-[44px] px-3.5 sm:px-4 rounded-[18px] flex items-center gap-2 text-[14px] font-medium tracking-[-0.01em] whitespace-nowrap cursor-pointer active:scale-[0.97] transition-[transform,background-color,color] duration-150 ease-out ${
              projectsOpen ? activeSurface : `${textPrimary} ${idleHover}`
            }`}
          >
            <Building2 className="w-[17px] h-[17px] shrink-0" strokeWidth={1.9} />
            <span>Projects</span>
            <span
              className={`tabular-nums text-[12px] font-semibold leading-none px-1.5 py-1 rounded-full ${
                projectsOpen
                  ? isNight
                    ? 'bg-[#14171f]/12 text-[#14171f]'
                    : 'bg-white/20 text-white'
                  : isNight
                    ? 'bg-white/12 text-white/90'
                    : 'bg-black/[0.07] text-[#14171f]'
              }`}
            >
              {projectCount}
            </span>
          </button>

          {/* Neo character focus & gesture toggle */}
          <button
            type="button"
            onClick={handleAction(onFocusNeo)}
            aria-expanded={neoBarOpen}
            aria-label="Neo"
            className={`min-h-[44px] px-3.5 rounded-[18px] flex items-center gap-1.5 text-[14px] font-medium tracking-[-0.01em] whitespace-nowrap cursor-pointer active:scale-[0.97] transition-[transform,background-color,color] duration-150 ease-out ${
              neoBarOpen ? activeSurface : `${textPrimary} ${idleHover}`
            }`}
          >
            <User className="w-[17px] h-[17px] shrink-0" strokeWidth={1.9} />
            <span>Neo</span>
          </button>

          {/* Hairline vertical divider */}
          <span
            className={`w-px h-5 mx-1 shrink-0 ${dividerColor}`}
            aria-hidden="true"
          />

          {/* Day / Night toggle */}
          <button
            type="button"
            onClick={handleAction(onToggleNight)}
            aria-label={isNight ? 'Switch to day' : 'Switch to night'}
            title={isNight ? 'Day' : 'Night'}
            className={`min-h-[44px] min-w-[44px] rounded-[18px] flex items-center justify-center cursor-pointer active:scale-[0.97] transition-[transform,background-color,color] duration-150 ease-out ${
              isNight
                ? 'text-white/70 hover:text-[#f4f6f9]'
                : 'text-[#525968] hover:text-[#14171f]'
            } ${idleHover}`}
          >
            {isNight ? (
              <Sun className="w-[18px] h-[18px]" strokeWidth={1.9} />
            ) : (
              <Moon className="w-[18px] h-[18px]" strokeWidth={1.9} />
            )}
          </button>

          {/* Sound toggle */}
          <button
            type="button"
            onClick={() => {
              onToggleSound();
            }}
            aria-label={soundEnabled ? 'Mute sound' : 'Turn sound on'}
            aria-pressed={soundEnabled}
            title="Sound"
            className={`min-h-[44px] min-w-[44px] rounded-[18px] flex items-center justify-center cursor-pointer active:scale-[0.97] transition-[transform,background-color,color] duration-150 ease-out ${
              soundEnabled ? textPrimary : textMuted
            } ${idleHover}`}
          >
            {soundEnabled ? (
              <Volume2 className="w-[18px] h-[18px]" strokeWidth={1.9} />
            ) : (
              <VolumeX className="w-[18px] h-[18px]" strokeWidth={1.9} />
            )}
          </button>

          {/* Town overview reset button */}
          <button
            type="button"
            onClick={handleAction(onResetView)}
            aria-label="Town overview"
            title="Overview"
            className={`min-h-[44px] min-w-[44px] rounded-[18px] flex items-center justify-center cursor-pointer active:scale-[0.97] transition-[transform,background-color,color] duration-150 ease-out ${textPrimary} ${idleHover}`}
          >
            <Compass className="w-[18px] h-[18px]" strokeWidth={1.9} />
          </button>
        </div>
      </motion.nav>
    </>
  );
}
