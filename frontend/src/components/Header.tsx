"use client";

import Image from "next/image";
import React, { useEffect, useRef, useState } from "react";

import {
  CheckIcon,
  MenuIcon,
  RefreshIcon,
  XIcon,
} from "@/components/Icons";
import { UI_COPY } from "@/lib/i18n";
import type { BookingStep, HealthResponse, UiLanguage } from "@/types/careseat";

interface HeaderProps {
  uiLang: UiLanguage;
  onToggleUiLang: (lang: UiLanguage) => void;
  health: HealthResponse | null;
  healthLoading: boolean;
  healthError: boolean;
  onRetryAll: () => void;
  hasLogo?: boolean;
  currentStep?: BookingStep;
  maxReachableStep?: BookingStep;
  onNavigateStep?: (step: BookingStep) => void;
  onResetFlow?: () => void;
}

export function Header({
  uiLang,
  onToggleUiLang,
  health,
  healthLoading,
  healthError,
  onRetryAll,
  hasLogo = false,
  currentStep = 1,
  maxReachableStep = 1,
  onNavigateStep,
  onResetFlow,
}: HeaderProps) {
  const t = UI_COPY[uiLang];
  const [logoError, setLogoError] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const handleOutsideClick = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const statusText = healthLoading
    ? t.apiChecking
    : health && !healthError
    ? `${t.apiOnline} · ${health.comfort_profiles_count}`
    : t.apiOffline;

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#06070b]/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => onResetFlow?.()}
          className="flex min-w-0 items-center gap-3 text-left transition hover:opacity-90"
        >
          {hasLogo && !logoError ? (
            <div className="relative h-11 w-12 shrink-0 overflow-hidden rounded-xl border border-amber-400/35 bg-black shadow-[0_0_20px_rgba(245,158,11,0.18)]">
              <Image
                src="/careseat-logo.png"
                alt="CareSeat AI — Cinema Seat Discovery"
                fill
                sizes="48px"
                priority
                className="object-contain p-0.5"
                onError={() => setLogoError(true)}
              />
            </div>
          ) : (
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-black text-amber-200">
              <span className="text-sm font-bold tracking-tight">CS</span>
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-lg font-bold tracking-tight text-white sm:text-xl">
                CareSeat <span className="text-amber-300">AI</span>
              </h1>
              <span className="hidden rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200 md:inline-block">
                Cinema Seat Discovery
              </span>
            </div>
            <p className="hidden truncate text-xs text-zinc-400 sm:block">
              {t.subtitle}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 sm:gap-3">
          {/* Status badge */}
          <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs sm:flex">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                healthLoading
                  ? "animate-pulse bg-amber-400"
                  : health && !healthError
                  ? "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]"
                  : "bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.8)]"
              }`}
            />
            <span className="font-medium text-zinc-200">{statusText}</span>
            {healthError && (
              <button
                type="button"
                onClick={onRetryAll}
                className="ml-1 inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white transition hover:bg-white/20"
                title={t.retry}
              >
                <RefreshIcon className="h-3 w-3" />
                <span>{t.retry}</span>
              </button>
            )}
          </div>

          {/* Language pill */}
          <div
            className="hidden rounded-full border border-white/10 bg-white/[0.04] p-0.5 text-xs sm:inline-flex"
            role="group"
            aria-label="UI Language"
          >
            <button
              type="button"
              onClick={() => onToggleUiLang("en")}
              className={`rounded-full px-2.5 py-1 font-medium transition ${
                uiLang === "en"
                  ? "bg-amber-400 text-zinc-950 font-semibold"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onToggleUiLang("ta")}
              className={`rounded-full px-2.5 py-1 font-medium transition ${
                uiLang === "ta"
                  ? "bg-amber-400 text-zinc-950 font-semibold"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              தமிழ்
            </button>
          </div>

          {/* Always-visible Compact Menu Dropdown Button (Desktop & Mobile) */}
          <div className="relative" ref={menuContainerRef}>
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              onClick={() => setMenuOpen((prev) => !prev)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                menuOpen
                  ? "border-amber-400/80 bg-amber-500/20 text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.28)]"
                  : "border-white/15 bg-white/[0.05] text-zinc-100 hover:border-white/30 hover:bg-white/10"
              }`}
            >
              {menuOpen ? (
                <XIcon className="h-4 w-4" />
              ) : (
                <MenuIcon className="h-4 w-4" />
              )}
              <span>{t.menuLabel}</span>
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 z-50 mt-2 w-72 rounded-2xl border border-white/15 bg-[#0c0e16]/95 p-3 shadow-[0_20px_50px_rgba(0,0,0,0.75)] backdrop-blur-xl"
              >
                {/* Quick Step Switcher */}
                <div>
                  <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    {t.menuQuickSteps}
                  </p>
                  <div className="space-y-1">
                    {t.steps.map((label, idx) => {
                      const stepNum = (idx + 1) as BookingStep;
                      const active = currentStep === stepNum;
                      const unlocked =
                        Boolean(onNavigateStep) &&
                        (stepNum <= maxReachableStep || stepNum < currentStep);
                      const completed = stepNum < currentStep;

                      return (
                        <button
                          key={label}
                          type="button"
                          role="menuitem"
                          disabled={!unlocked}
                          onClick={() => {
                            if (unlocked && onNavigateStep) {
                              onNavigateStep(stepNum);
                              setMenuOpen(false);
                            }
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-medium transition ${
                            active
                              ? "border border-amber-400/50 bg-amber-500/20 text-amber-100"
                              : unlocked
                              ? "text-zinc-200 hover:bg-white/[0.07]"
                              : "cursor-not-allowed text-zinc-600"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <span
                              className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                                active
                                  ? "bg-amber-400 text-zinc-950"
                                  : completed
                                  ? "bg-emerald-400 text-zinc-950"
                                  : "bg-white/10 text-zinc-400"
                              }`}
                            >
                              {completed ? "✓" : stepNum}
                            </span>
                            <span>{label}</span>
                          </span>
                          {active && (
                            <CheckIcon className="h-3.5 w-3.5 text-amber-300" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Reset / Start Over */}
                {onResetFlow && (
                  <div className="mt-2.5 border-t border-white/10 pt-2.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onResetFlow();
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-rose-200 transition hover:border-rose-400/40 hover:bg-rose-500/15"
                    >
                      <RefreshIcon className="h-3.5 w-3.5" />
                      <span>{t.menuResetFlow}</span>
                    </button>
                  </div>
                )}

                {/* Language + API Status inside Dropdown */}
                <div className="mt-2.5 space-y-2 border-t border-white/10 pt-2.5">
                  <div className="flex items-center justify-between px-1 text-xs">
                    <span className="text-zinc-400">{t.menuLanguageLabel}</span>
                    <div className="inline-flex rounded-full border border-white/10 bg-black/40 p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => onToggleUiLang("en")}
                        className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                          uiLang === "en"
                            ? "bg-amber-400 text-zinc-950 font-semibold"
                            : "text-zinc-400 hover:text-white"
                        }`}
                      >
                        EN
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleUiLang("ta")}
                        className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                          uiLang === "ta"
                            ? "bg-amber-400 text-zinc-950 font-semibold"
                            : "text-zinc-400 hover:text-white"
                        }`}
                      >
                        தமிழ்
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-[11px]">
                    <span className="text-zinc-400">{t.menuStatusLabel}</span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          healthLoading
                            ? "animate-pulse bg-amber-400"
                            : health && !healthError
                            ? "bg-emerald-400"
                            : "bg-rose-500"
                        }`}
                      />
                      <span className="font-medium text-zinc-200">
                        {statusText}
                      </span>
                      {healthError && (
                        <button
                          type="button"
                          onClick={() => {
                            onRetryAll();
                            setMenuOpen(false);
                          }}
                          className="ml-1 rounded border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-white/20"
                        >
                          {t.retry}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
