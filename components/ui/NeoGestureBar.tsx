'use client';

import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Hand, Music, RotateCcw, X, Zap } from 'lucide-react';
import { playClick, playGestureChime } from '@/lib/soundEffects';

export type NeoGesture = 'Idle' | 'Wave' | 'PortalShoot' | 'Dance';

interface NeoGestureBarProps {
  open: boolean;
  activeGesture: NeoGesture;
  isNight: boolean;
  onSelectGesture: (gesture: NeoGesture) => void;
  onReplayIntro: () => void;
  onClose: () => void;
}

const SPRING = { type: 'spring' as const, bounce: 0, duration: 0.35 };

const GESTURES: Array<{
  id: Exclude<NeoGesture, 'Idle'>;
  label: string;
  Icon: typeof Hand;
}> = [
  { id: 'Wave', label: 'Wave', Icon: Hand },
  { id: 'Dance', label: 'Dance', Icon: Music },
  { id: 'PortalShoot', label: 'Portal', Icon: Zap },
];

export function NeoGestureBar({
  open,
  activeGesture,
  isNight,
  onSelectGesture,
  onReplayIntro,
  onClose,
}: NeoGestureBarProps) {
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        playClick();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const glassClass = isNight ? 'apple-glass-dark' : 'apple-glass';
  const textPrimary = isNight ? 'text-[#f4f6f9]' : 'text-[#14171f]';
  const textMuted = isNight ? 'text-white/70' : 'text-[#525968]';
  const dividerColor = isNight ? 'bg-white/15' : 'bg-[#14171f]/12';
  const idleHover = isNight ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]';
  const activeSurface = isNight
    ? 'bg-white text-[#14171f]'
    : 'bg-[#14171f] text-white';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="neo-gesture-bar"
          role="toolbar"
          aria-label="Neo actions"
          initial={{ opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.96 }}
          transition={SPRING}
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-30 pb-[env(safe-area-inset-bottom)] max-w-[calc(100vw-24px)]"
        >
          <div
            className={`${glassClass} rounded-[22px] p-1.5 flex items-center gap-1 overflow-x-auto`}
          >
            {GESTURES.map(({ id, label, Icon }) => {
              const isActive = activeGesture === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    playGestureChime();
                    onSelectGesture(id);
                  }}
                  aria-pressed={isActive}
                  className={`min-h-[44px] px-3.5 rounded-[16px] flex items-center gap-1.5 text-[14px] font-medium tracking-[-0.01em] whitespace-nowrap cursor-pointer active:scale-[0.97] transition-[transform,background-color,color] duration-150 ease-out ${
                    isActive ? activeSurface : `${textPrimary} ${idleHover}`
                  }`}
                >
                  <Icon className="w-[16px] h-[16px] shrink-0" strokeWidth={1.9} />
                  <span>{label}</span>
                </button>
              );
            })}

            <span
              className={`w-px h-5 mx-1 shrink-0 ${dividerColor}`}
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={() => {
                playClick();
                onReplayIntro();
              }}
              className={`min-h-[44px] px-3.5 rounded-[16px] flex items-center gap-1.5 text-[14px] font-medium tracking-[-0.01em] whitespace-nowrap cursor-pointer active:scale-[0.97] transition-[transform,background-color,color] duration-150 ease-out ${textPrimary} ${idleHover}`}
            >
              <RotateCcw className="w-[15px] h-[15px] shrink-0" strokeWidth={1.9} />
              <span>Replay Intro</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playClick();
                onClose();
              }}
              aria-label="Close"
              className={`min-h-[44px] min-w-[44px] rounded-[16px] flex items-center justify-center shrink-0 cursor-pointer active:scale-[0.97] transition-[transform,background-color,color] duration-150 ease-out ${textMuted} ${idleHover}`}
            >
              <X className="w-[16px] h-[16px]" strokeWidth={2} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
