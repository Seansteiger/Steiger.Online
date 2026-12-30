'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  Cpu,
  Globe,
  Layers,
  Lock,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShoppingBag,
} from 'lucide-react';
import { STEIGER_HQ_INFO, type TownBuilding } from '@/lib/townData';
import { playClick, playModalClose, playModalOpen } from '@/lib/soundEffects';

interface ProjectComputerModalProps {
  building: TownBuilding | null;
  onClose: () => void;
}

const SPRING = { type: 'spring' as const, bounce: 0, duration: 0.34 };

type BrowserTab = 'live' | 'about';

function getServiceIcon(name: string) {
  switch (name) {
    case 'Globe':
      return Globe;
    case 'ShoppingBag':
      return ShoppingBag;
    case 'Layers':
      return Layers;
    case 'Cpu':
      return Cpu;
    default:
      return Globe;
  }
}

export function ProjectComputerModal({
  building,
  onClose,
}: ProjectComputerModalProps) {
  const [activeTab, setActiveTab] = useState<BrowserTab>('live');
  const [reloadKey, setReloadKey] = useState(0);
  const [iframeLoaded, setIframeLoaded] = useState(false);

  const buildingId = building?.id ?? null;

  useEffect(() => {
    if (!buildingId) return;
    setActiveTab('live');
    setReloadKey(0);
    setIframeLoaded(false);
    playModalOpen();
  }, [buildingId]);

  useEffect(() => {
    if (!building) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        playModalClose();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [building, onClose]);

  const handleClose = () => {
    playModalClose();
    onClose();
  };

  const handleRefresh = () => {
    playClick();
    setIframeLoaded(false);
    setReloadKey((k) => k + 1);
  };

  const isHQ = building?.id === 'steiger-hq';
  const canEmbedLive = Boolean(building && !isHQ && building.url && building.embeddable);

  return (
    <AnimatePresence>
      {building && (
        <motion.div
          key="computer-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          onClick={handleClose}
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
        >
          <motion.div
            key={building.id}
            role="dialog"
            aria-modal="true"
            aria-label={building.name}
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={SPRING}
            onClick={(e) => e.stopPropagation()}
            className="w-[min(96vw,1240px)] h-[min(90vh,860px)] rounded-[22px] overflow-hidden shadow-2xl border border-black/[0.12] bg-[#f8f7f3] flex flex-col"
          >
            {/* Browser title & address bar (56px) */}
            <header className="h-[56px] shrink-0 px-3 sm:px-3.5 bg-[#f2f1ed]/95 border-b border-black/[0.08] flex items-center gap-2 sm:gap-3 select-none">
              {/* Left: Single combined Close pill with subtle red dot indicator */}
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close window"
                className="min-h-[40px] px-3.5 rounded-full bg-black/[0.06] hover:bg-black/[0.1] text-[#14171f] text-[13px] font-medium flex items-center gap-2 shrink-0 cursor-pointer active:scale-[0.97] transition-[transform,background-color] duration-150 ease-out"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full bg-[#ff5f57] border border-black/[0.16] shrink-0"
                  aria-hidden="true"
                />
                <span>Close</span>
              </button>

              {/* Center: clean address bar */}
              <div className="flex-1 min-w-0 max-w-[540px] mx-auto h-[40px] pl-3.5 pr-1 rounded-full bg-white border border-black/[0.08] flex items-center gap-2 shadow-[0_1px_2px_rgba(20,23,31,0.04)]">
                <Lock
                  className="w-3.5 h-3.5 text-[#525968] shrink-0"
                  strokeWidth={2}
                />
                <span className="font-mono text-[12px] sm:text-[13px] text-[#14171f] truncate">
                  {building.displayDomain}
                </span>
                {canEmbedLive && activeTab === 'live' && (
                  <button
                    type="button"
                    onClick={handleRefresh}
                    aria-label="Reload page"
                    title="Reload"
                    className="ml-auto w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-[#525968] hover:text-[#14171f] hover:bg-black/[0.06] cursor-pointer active:scale-[0.97] transition-[transform,background-color,color] duration-150"
                  >
                    <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} />
                  </button>
                )}
              </div>

              {/* Right: Live/About switch + Open Site link */}
              <div className="flex items-center gap-2 shrink-0">
                {canEmbedLive && (
                  <div
                    role="tablist"
                    aria-label="View mode"
                    className="hidden sm:flex items-center p-0.5 rounded-[12px] bg-black/[0.06]"
                  >
                    {(['live', 'about'] as const).map((tab) => {
                      const active = activeTab === tab;
                      return (
                        <button
                          key={tab}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => {
                            playClick();
                            setActiveTab(tab);
                          }}
                          className={`relative px-3.5 min-h-[36px] rounded-[9px] text-[12px] font-medium cursor-pointer active:scale-[0.97] transition-[transform,color] duration-150 ${
                            active
                              ? 'text-[#14171f]'
                              : 'text-[#525968] hover:text-[#14171f]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="browser-tab-pill"
                              transition={SPRING}
                              className="absolute inset-0 rounded-[9px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                            />
                          )}
                          <span className="relative z-10">
                            {tab === 'live' ? 'Live' : 'About'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {building.url && (
                  <a
                    href={building.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => playClick()}
                    className="min-h-[40px] px-3.5 rounded-full bg-[#14171f] hover:bg-[#232836] text-white text-[13px] font-medium flex items-center gap-1 whitespace-nowrap active:scale-[0.97] transition-[transform,background-color] duration-150 ease-out"
                  >
                    <span className="hidden sm:inline">Open Site</span>
                    <span className="sm:hidden">Open</span>
                    <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={2.1} />
                  </a>
                )}
              </div>
            </header>

            {/* Mobile Live/About switch bar */}
            {canEmbedLive && (
              <div className="sm:hidden shrink-0 px-3 py-2 bg-[#f2f1ed] border-b border-black/[0.08]">
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[12px] bg-black/[0.06]">
                  {(['live', 'about'] as const).map((tab) => {
                    const active = activeTab === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => {
                          playClick();
                          setActiveTab(tab);
                        }}
                        className={`min-h-[40px] rounded-[10px] text-[13px] font-medium active:scale-[0.97] transition-[transform,background-color,color] duration-150 ${
                          active
                            ? 'bg-white text-[#14171f] shadow-sm'
                            : 'text-[#525968]'
                        }`}
                      >
                        {tab === 'live' ? 'Live' : 'About'}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Window Body */}
            <div className="relative flex-1 min-h-0 bg-[#f8f7f3]">
              {isHQ ? (
                <SteigerHQView />
              ) : canEmbedLive && activeTab === 'live' ? (
                <div className="relative w-full h-full bg-white">
                  {/* Slim top loading indicator */}
                  <div
                    className={`pointer-events-none absolute top-0 left-0 right-0 h-[2.5px] z-10 overflow-hidden transition-opacity duration-300 ${
                      iframeLoaded ? 'opacity-0' : 'opacity-100'
                    }`}
                    aria-hidden="true"
                  >
                    <motion.div
                      initial={{ x: '-100%' }}
                      animate={{ x: '200%' }}
                      transition={{
                        repeat: Infinity,
                        duration: 1.15,
                        ease: 'easeInOut',
                      }}
                      className="h-full w-1/2 bg-[#0f766e]"
                    />
                  </div>

                  <iframe
                    key={`${building.id}-${reloadKey}`}
                    src={building.url!}
                    title={building.name}
                    className="w-full h-full border-0 bg-white"
                    loading="eager"
                    allow="clipboard-read; clipboard-write; fullscreen"
                    onLoad={() => setIframeLoaded(true)}
                  />
                </div>
              ) : (
                <ProjectAboutView building={building} />
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ProjectAboutView({ building }: { building: TownBuilding }) {
  return (
    <div className="modal-scroll h-full w-full">
      <div className="min-h-full p-5 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center max-w-[1160px] mx-auto">
        {/* Left (60%): Cleanly framed preview image or typographic card */}
        <div className="lg:col-span-7">
          <div className="rounded-[18px] bg-white border border-black/[0.08] p-2 shadow-[0_8px_28px_-14px_rgba(20,23,31,0.16)]">
            {building.previewImage ? (
              <div className="rounded-[10px] overflow-hidden border border-black/[0.06] bg-[#efede7] aspect-[16/10]">
                <img
                  src={building.previewImage}
                  alt={`${building.name} preview`}
                  className="w-full h-full object-cover object-top"
                />
              </div>
            ) : (
              <div className="rounded-[10px] border border-black/[0.06] bg-[#efede7] aspect-[16/10] flex flex-col items-center justify-center p-8 text-center">
                <span
                  className="w-10 h-1 rounded-full mb-5"
                  style={{ backgroundColor: building.accentColor }}
                  aria-hidden="true"
                />
                <p className="font-display text-[26px] sm:text-[32px] font-semibold tracking-[-0.03em] text-[#14171f]">
                  {building.name}
                </p>
                <p className="mt-2 font-mono text-[13px] text-[#525968]">
                  {building.displayDomain}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right (40%): Clean project details */}
        <div className="lg:col-span-5 flex flex-col items-start">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[12px] font-medium bg-black/[0.05] text-[#525968]">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: building.accentColor }}
              aria-hidden="true"
            />
            {building.buildingLabel}
          </span>

          <h2 className="mt-4 font-display text-[28px] sm:text-[34px] font-semibold leading-[1.08] tracking-[-0.03em] text-[#14171f] text-balance">
            {building.name}
          </h2>

          <p className="mt-3 text-[16px] leading-[1.55] text-[#14171f]/85">
            {building.tagline}
          </p>

          <p className="mt-3 text-[14px] leading-[1.6] text-[#525968]">
            {building.description}
          </p>

          {building.highlights.length > 0 && (
            <ul className="mt-5 space-y-2.5 w-full">
              {building.highlights.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 text-[14px] text-[#14171f]"
                >
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-[#0f766e]/12 text-[#0f766e] flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" strokeWidth={2.5} />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}

          {building.url && (
            <div className="mt-7 w-full flex flex-col items-start gap-2.5">
              <a
                href={building.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => playClick()}
                className="min-h-[46px] px-5 rounded-full bg-[#14171f] hover:bg-[#232836] text-white text-[14px] font-medium inline-flex items-center gap-2 active:scale-[0.97] transition-[transform,background-color] duration-150 ease-out"
              >
                <span>Open Live Site</span>
                <ArrowUpRight className="w-4 h-4" strokeWidth={2.1} />
              </a>

              {!building.embeddable && (
                <p className="text-[13px] text-[#525968]">
                  This site opens in its own tab for security.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SteigerHQView() {
  return (
    <div className="modal-scroll h-full w-full bg-[#f8f7f3]">
      <div className="max-w-[1080px] mx-auto px-5 py-7 sm:px-9 sm:py-10 space-y-10">
        {/* Studio Header */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-black/[0.08]">
          <div className="max-w-[600px]">
            <div className="inline-flex items-center gap-2 text-[13px] font-medium text-[#525968]">
              <MapPin className="w-3.5 h-3.5 text-[#0f766e]" strokeWidth={2} />
              <span>{STEIGER_HQ_INFO.location}</span>
            </div>
            <h2 className="mt-2.5 font-display text-[32px] sm:text-[42px] font-semibold leading-[1.06] tracking-[-0.03em] text-[#14171f] text-balance">
              {STEIGER_HQ_INFO.name}
            </h2>
            <p className="mt-3 text-[16px] leading-[1.55] text-[#525968]">
              {STEIGER_HQ_INFO.tagline}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={STEIGER_HQ_INFO.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => playClick()}
              className="min-h-[44px] px-5 rounded-full bg-[#0f766e] hover:bg-[#0d625b] text-white text-[14px] font-medium inline-flex items-center gap-2 active:scale-[0.97] transition-[transform,background-color] duration-150 ease-out"
            >
              <Phone className="w-4 h-4" strokeWidth={2} />
              <span>WhatsApp Us</span>
            </a>
            <a
              href={`mailto:${STEIGER_HQ_INFO.email}`}
              onClick={() => playClick()}
              className="min-h-[44px] px-5 rounded-full bg-white hover:bg-black/[0.03] border border-black/[0.1] text-[#14171f] text-[14px] font-medium inline-flex items-center gap-2 active:scale-[0.97] transition-[transform,background-color] duration-150 ease-out"
            >
              <Mail className="w-4 h-4" strokeWidth={2} />
              <span>Email</span>
            </a>
            <span className="text-[13px] font-medium text-[#525968] tabular-nums pl-1">
              {STEIGER_HQ_INFO.phone}
            </span>
          </div>
        </section>

        {/* Services (Asymmetric editorial layout) */}
        <section>
          <div className="mb-4">
            <h3 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[#14171f]">
              Services
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {STEIGER_HQ_INFO.services.map((service) => {
              const Icon = getServiceIcon(service.icon);
              return (
                <article
                  key={service.id}
                  className="rounded-[18px] bg-white border border-black/[0.08] p-5 flex flex-col gap-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-[11px] bg-[#0f766e]/10 text-[#0f766e] flex items-center justify-center shrink-0">
                      <Icon className="w-[18px] h-[18px]" strokeWidth={1.9} />
                    </span>
                    <h4 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[#14171f]">
                      {service.title}
                    </h4>
                  </div>
                  <p className="text-[14px] leading-[1.55] text-[#525968]">
                    {service.description}
                  </p>
                  <ul className="pt-1 space-y-1.5">
                    {service.features.map((feat) => (
                      <li
                        key={feat}
                        className="flex items-center gap-2 text-[13px] text-[#14171f]/85"
                      >
                        <Check
                          className="w-3.5 h-3.5 text-[#0f766e] shrink-0"
                          strokeWidth={2.4}
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </section>

        {/* Pricing Tiers */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 mb-4">
            <h3 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[#14171f]">
              Pricing
            </h3>
            <span className="text-[13px] text-[#525968]">
              50% deposit to start, 50% on launch.
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {STEIGER_HQ_INFO.pricingTiers.map((tier) => {
              const isPopular = 'popular' in tier && tier.popular;
              return (
                <article
                  key={tier.id}
                  className={`rounded-[18px] p-5 flex flex-col border ${
                    isPopular
                      ? 'bg-[#14171f] text-white border-[#14171f]'
                      : 'bg-white text-[#14171f] border-black/[0.08]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        isPopular
                          ? 'bg-white/15 text-white'
                          : 'bg-black/[0.05] text-[#525968]'
                      }`}
                    >
                      {tier.badge}
                    </span>
                    <span
                      className={`text-[11px] tabular-nums ${
                        isPopular ? 'text-white/65' : 'text-[#525968]'
                      }`}
                    >
                      {tier.turnaround}
                    </span>
                  </div>

                  <h4 className="mt-3.5 font-display text-[17px] font-semibold tracking-[-0.015em]">
                    {tier.name}
                  </h4>

                  <div className="mt-2.5 flex items-baseline gap-2">
                    <span className="text-[24px] font-semibold tracking-[-0.025em] tabular-nums">
                      {tier.devPrice}
                    </span>
                  </div>
                  <p
                    className={`text-[12px] tabular-nums mt-0.5 ${
                      isPopular ? 'text-white/70' : 'text-[#525968]'
                    }`}
                  >
                    + {tier.hostPrice} hosting
                  </p>

                  <ul
                    className={`mt-4 pt-4 border-t space-y-2 text-[13px] leading-[1.4] flex-1 ${
                      isPopular
                        ? 'border-white/12 text-white/85'
                        : 'border-black/[0.07] text-[#525968]'
                    }`}
                  >
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check
                          className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                            isPopular ? 'text-[#5eead4]' : 'text-[#0f766e]'
                          }`}
                          strokeWidth={2.4}
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </section>

        {/* 4-Step Process */}
        <section className="pb-2">
          <h3 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[#14171f] mb-4">
            Process
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {STEIGER_HQ_INFO.processSteps.map((step) => (
              <div
                key={step.step}
                className="rounded-[16px] bg-white border border-black/[0.08] p-4"
              >
                <span className="font-mono text-[12px] font-medium text-[#0f766e] tabular-nums">
                  {step.step}
                </span>
                <h4 className="mt-1.5 text-[15px] font-semibold tracking-[-0.01em] text-[#14171f]">
                  {step.title}
                </h4>
                <p className="mt-1 text-[13px] leading-[1.5] text-[#525968]">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Clean contact footer */}
        <footer className="pt-5 border-t border-black/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px] text-[#525968]">
          <span>Hosting starts once your site is live.</span>
          <a
            href={`mailto:${STEIGER_HQ_INFO.email}`}
            className="text-[#14171f] hover:underline font-medium"
          >
            {STEIGER_HQ_INFO.email}
          </a>
        </footer>
      </div>
    </div>
  );
}
