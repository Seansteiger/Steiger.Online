'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Building2,
  Calendar,
  ChevronRight,
  Church,
  Disc3,
  Dumbbell,
  FileText,
  Fuel,
  Gamepad2,
  Headphones,
  Home,
  Landmark,
  Monitor,
  QrCode,
  Search,
  ShoppingBag,
  Store,
  Trees,
  X,
} from 'lucide-react';
import type { BuildingKind, ProjectCategory, TownBuilding } from '@/lib/townData';
import { playClick } from '@/lib/soundEffects';

interface ProjectsMenuProps {
  open: boolean;
  buildings: TownBuilding[];
  selectedId: string | null;
  isNight: boolean;
  onSelectBuilding: (buildingId: string) => void;
  onClose: () => void;
}

const SPRING = { type: 'spring' as const, bounce: 0, duration: 0.35 };

const CATEGORIES: Array<'All' | ProjectCategory> = [
  'All',
  'Business',
  'Apps',
  'Community',
  'Agency',
];

function getBuildingIcon(kind: BuildingKind) {
  switch (kind) {
    case 'town-hall':
      return Landmark;
    case 'shop':
      return Store;
    case 'gym':
      return Dumbbell;
    case 'church':
      return Church;
    case 'internet-cafe':
      return Monitor;
    case 'club':
      return Disc3;
    case 'accommodation':
      return Home;
    case 'fuel-station':
      return Fuel;
    case 'lodge':
      return Trees;
    case 'event-hall':
      return Calendar;
    case 'sound-studio':
      return Headphones;
    case 'finance-office':
      return Building2;
    case 'arcade':
      return Gamepad2;
    case 'print-house':
      return FileText;
    case 'tech-kiosk':
      return QrCode;
    case 'boutique':
      return ShoppingBag;
    default:
      return Building2;
  }
}

export function ProjectsMenu({
  open,
  buildings,
  selectedId,
  isNight,
  onSelectBuilding,
  onClose,
}: ProjectsMenuProps) {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'All' | ProjectCategory>('All');
  const inputRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    if (open) {
      const id = window.setTimeout(() => {
        inputRef.current?.focus({ preventScroll: true });
      }, 60);
      return () => window.clearTimeout(id);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return buildings.filter((b) => {
      if (activeCategory !== 'All' && b.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.buildingLabel.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.displayDomain.toLowerCase().includes(q)
      );
    });
  }, [buildings, query, activeCategory]);

  const glassClass = isNight ? 'apple-glass-dark' : 'apple-glass';
  const textPrimary = isNight ? 'text-[#f4f6f9]' : 'text-[#14171f]';
  const textMuted = isNight ? 'text-white/60' : 'text-[#525968]';
  const hairline = isNight ? 'border-white/10' : 'border-black/[0.08]';
  const searchBg = isNight ? 'bg-white/[0.08]' : 'bg-black/[0.045]';
  const rowHover = isNight ? 'hover:bg-white/[0.09]' : 'hover:bg-black/[0.045]';
  const rowSelected = isNight ? 'bg-white/[0.14]' : 'bg-black/[0.075]';
  const iconBoxBg = isNight ? 'bg-white/[0.09]' : 'bg-white/90';

  return (
    <AnimatePresence>
      {open && (
        <motion.section
          key="projects-menu"
          role="dialog"
          aria-modal="false"
          aria-label="Projects directory"
          initial={{ opacity: 0, y: 14, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.97 }}
          transition={SPRING}
          className="fixed bottom-24 left-1/2 -translate-x-1/2 w-[min(92vw,540px)] max-h-[64vh] z-40 pb-[env(safe-area-inset-bottom)] flex flex-col"
        >
          <div
            className={`${glassClass} rounded-[24px] p-2.5 flex flex-col max-h-[64vh] overflow-hidden`}
          >
            {/* Search row */}
            <div className="flex items-center gap-2">
              <div
                className={`${searchBg} flex-1 flex items-center gap-2.5 h-[44px] px-3.5 rounded-[14px] border ${hairline}`}
              >
                <Search
                  className={`w-[17px] h-[17px] shrink-0 ${textMuted}`}
                  strokeWidth={2}
                />
                <input
                  ref={inputRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find a building or project..."
                  aria-label="Find a building or project"
                  className={`w-full bg-transparent text-[16px] leading-none outline-none ${textPrimary} ${
                    isNight
                      ? 'placeholder:text-white/55'
                      : 'placeholder:text-[#525968]'
                  }`}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className={`min-w-[36px] min-h-[36px] -mr-1.5 rounded-full flex items-center justify-center shrink-0 cursor-pointer active:scale-[0.97] transition-[transform,background-color] duration-150 ease-out ${textMuted} ${rowHover}`}
                  >
                    <X className="w-4 h-4" strokeWidth={2.2} />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  playClick();
                  onClose();
                }}
                aria-label="Close"
                className={`min-h-[44px] min-w-[44px] rounded-[14px] flex items-center justify-center shrink-0 cursor-pointer active:scale-[0.97] transition-[transform,background-color] duration-150 ease-out ${textMuted} ${rowHover}`}
              >
                <X className="w-[18px] h-[18px]" strokeWidth={2} />
              </button>
            </div>

            {/* Category filter tabs */}
            <div
              role="tablist"
              aria-label="Filter by category"
              className={`flex items-center gap-1 pt-2.5 pb-2 px-0.5 overflow-x-auto border-b ${hairline}`}
            >
              {CATEGORIES.map((category) => {
                const isActive = activeCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      playClick();
                      setActiveCategory(category);
                    }}
                    className={`relative min-h-[38px] px-3.5 rounded-full text-[13px] font-medium tracking-[-0.01em] whitespace-nowrap cursor-pointer active:scale-[0.97] transition-[transform,color] duration-150 ease-out ${
                      isActive
                        ? isNight
                          ? 'text-[#14171f]'
                          : 'text-white'
                        : isNight
                          ? 'text-white/65 hover:text-[#f4f6f9]'
                          : 'text-[#525968] hover:text-[#14171f]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="projects-category-pill"
                        transition={SPRING}
                        className={`absolute inset-0 rounded-full ${
                          isNight ? 'bg-white' : 'bg-[#14171f]'
                        }`}
                      />
                    )}
                    <span className="relative z-10">{category}</span>
                  </button>
                );
              })}

              <span
                className={`ml-auto pl-2 pr-1 text-[12px] tabular-nums shrink-0 ${textMuted}`}
              >
                {filtered.length}
              </span>
            </div>

            {/* Directory list */}
            <div className="modal-scroll pt-2 pr-0.5 flex-1 min-h-0">
              {filtered.length === 0 ? (
                <div className={`py-10 text-center text-[14px] ${textMuted}`}>
                  No matching buildings.
                </div>
              ) : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                  {filtered.map((building) => {
                    const Icon = getBuildingIcon(building.kind);
                    const isSelected = building.id === selectedId;
                    return (
                      <li key={building.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectBuilding(building.id);
                          }}
                          className={`w-full min-h-[54px] p-2 rounded-[16px] flex items-center gap-2.5 text-left cursor-pointer active:scale-[0.97] transition-[transform,background-color] duration-150 ease-out ${
                            isSelected ? rowSelected : rowHover
                          }`}
                        >
                          <span
                            className={`w-9 h-9 rounded-[8px] flex items-center justify-center shrink-0 border ${hairline} ${iconBoxBg}`}
                          >
                            <Icon
                              className="w-[17px] h-[17px]"
                              style={{ color: isNight ? '#e5e9f0' : building.accentColor }}
                              strokeWidth={1.85}
                            />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span
                              className={`block text-[14px] font-medium tracking-[-0.01em] truncate ${textPrimary}`}
                            >
                              {building.name}
                            </span>
                            <span
                              className={`block text-[12px] truncate ${textMuted}`}
                            >
                              {building.buildingLabel}
                            </span>
                          </span>
                          <ChevronRight
                            className={`w-4 h-4 shrink-0 ${textMuted}`}
                            strokeWidth={1.9}
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
