"use client";

import React from "react";

import { UI_COPY } from "@/lib/i18n";
import type { FormatType, ProjectionType, UiLanguage } from "@/types/careseat";

interface ScreeningControlsProps {
  uiLang: UiLanguage;
  format: FormatType;
  onChangeFormat: (format: FormatType) => void;
  projectionType: ProjectionType;
  onChangeProjectionType: (projection: ProjectionType) => void;
  ccEnabled: boolean;
  onToggleCc: (enabled: boolean) => void;
  adEnabled: boolean;
  onToggleAd: (enabled: boolean) => void;
  hasRampOrElevator: boolean;
  onToggleRamp: (enabled: boolean) => void;
}

const FORMAT_OPTIONS: { value: FormatType; label: string }[] = [
  { value: "2D", label: "2D" },
  { value: "DOLBY_2D", label: "DOLBY 2D" },
  { value: "3D", label: "3D" },
  { value: "SCREENX", label: "SCREENX" },
];

const PROJECTION_OPTIONS: { value: ProjectionType; label: string }[] = [
  { value: "standard_2d", label: "Standard 2D" },
  { value: "laser_high_brightness", label: "Laser High Brightness" },
  { value: "dolby_vision", label: "Dolby Vision" },
];

export function ScreeningControls({
  uiLang,
  format,
  onChangeFormat,
  projectionType,
  onChangeProjectionType,
  ccEnabled,
  onToggleCc,
  adEnabled,
  onToggleAd,
  hasRampOrElevator,
  onToggleRamp,
}: ScreeningControlsProps) {
  const t = UI_COPY[uiLang];

  const toggles: {
    id: string;
    label: string;
    checked: boolean;
    onChange: (next: boolean) => void;
  }[] = [
    {
      id: "cc-toggle",
      label: t.ccLabel,
      checked: ccEnabled,
      onChange: onToggleCc,
    },
    {
      id: "ad-toggle",
      label: t.adLabel,
      checked: adEnabled,
      onChange: onToggleAd,
    },
    {
      id: "ramp-toggle",
      label: t.rampLabel,
      checked: hasRampOrElevator,
      onChange: onToggleRamp,
    },
  ];

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl sm:p-6">
      <div>
        <h2 className="text-base font-semibold text-white sm:text-lg">
          {t.controlsTitle}
        </h2>
        <p className="text-xs text-zinc-400 sm:text-sm">
          Fine-tune format, projector brightness, CC, AD audio, or ramp access.
        </p>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
            {t.formatLabel}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
            {FORMAT_OPTIONS.map((opt) => {
              const active = format === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeFormat(opt.value)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? opt.value === "3D" || opt.value === "SCREENX"
                        ? "border-rose-400/70 bg-rose-500/15 text-rose-200 shadow-[0_0_16px_rgba(244,63,94,0.2)]"
                        : "border-blue-400/70 bg-blue-500/20 text-blue-200 shadow-[0_0_16px_rgba(59,130,246,0.22)]"
                      : "border-white/10 bg-black/35 text-zinc-300 hover:border-white/25 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
            {t.projectionLabel}
          </p>
          <div className="flex flex-col gap-2">
            {PROJECTION_OPTIONS.map((opt) => {
              const active = projectionType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeProjectionType(opt.value)}
                  className={`rounded-xl border px-3 py-2 text-left text-xs font-medium transition ${
                    active
                      ? opt.value === "laser_high_brightness"
                        ? "border-amber-400/70 bg-amber-500/15 text-amber-200"
                        : "border-blue-400/70 bg-blue-500/20 text-blue-200"
                      : "border-white/10 bg-black/35 text-zinc-300 hover:border-white/25 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
            {t.togglesLabel}
          </p>
          <div className="flex flex-col gap-2">
            {toggles.map((item) => (
              <button
                key={item.id}
                id={item.id}
                type="button"
                role="switch"
                aria-checked={item.checked}
                onClick={() => item.onChange(!item.checked)}
                className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-left transition hover:border-white/25"
              >
                <span className="text-xs font-medium text-zinc-200">
                  {item.label}
                </span>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
                    item.checked ? "bg-blue-500" : "bg-zinc-700"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                      item.checked ? "translate-x-4.5" : "translate-x-1"
                    }`}
                  />
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
