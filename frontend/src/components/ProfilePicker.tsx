"use client";

import React from "react";

import { SparklesIcon, WheelchairIcon } from "@/components/Icons";
import { UI_COPY } from "@/lib/i18n";
import type { ComfortProfile, UiLanguage } from "@/types/careseat";

interface ProfilePickerProps {
  uiLang: UiLanguage;
  profiles: ComfortProfile[];
  loading: boolean;
  error: string | null;
  selectedProfileCode: string | null;
  customQuizLabel: string | null;
  onSelectProfile: (code: string) => void;
  onOpenQuizModal: () => void;
}

function topPriorityLabels(profile: ComfortProfile): string[] {
  const entries: [string, number][] = [
    ["Neck", profile.w_neck ?? 0],
    ["Eye", profile.w_eye ?? 0],
    ["Posture", profile.w_posture ?? 0],
    ["Mobility", profile.w_mobility ?? 0],
    ["Dark", profile.w_dark_comfort ?? 0],
    ["Access", profile.w_accessibility ?? 0],
  ];
  return entries
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .filter(([, weight]) => weight > 0)
    .map(([name, weight]) => `${name} ${Math.round(weight * 100)}%`);
}

export function ProfilePicker({
  uiLang,
  profiles,
  loading,
  error,
  selectedProfileCode,
  customQuizLabel,
  onSelectProfile,
  onOpenQuizModal,
}: ProfilePickerProps) {
  const t = UI_COPY[uiLang];

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-white sm:text-lg">
            {t.profileTitle}
          </h2>
          <p className="text-xs text-zinc-400 sm:text-sm">{t.profileDesc}</p>
        </div>

        <button
          type="button"
          onClick={onOpenQuizModal}
          className={`inline-flex items-center gap-2 self-start rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
            customQuizLabel
              ? "border-cyan-400/75 bg-cyan-500/20 text-cyan-100 shadow-[0_0_18px_rgba(34,211,238,0.28)]"
              : "border-blue-400/45 bg-blue-500/15 text-blue-200 hover:bg-blue-500/25"
          }`}
        >
          <SparklesIcon className="h-3.5 w-3.5" />
          <span>
            {customQuizLabel
              ? `Custom Quiz: ${customQuizLabel}`
              : t.quickQuizBtn}
          </span>
        </button>
      </div>

      {loading ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-xl border border-white/10 bg-white/[0.04]"
            />
          ))}
        </div>
      ) : error ? (
        <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
          {error}
        </div>
      ) : profiles.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-white/15 bg-black/20 p-6 text-center text-sm text-zinc-400">
          {t.noProfilesEmpty}
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {profiles.map((profile) => {
            const active =
              !customQuizLabel && profile.code === selectedProfileCode;
            const priorities = topPriorityLabels(profile);
            const isWheelchair = profile.code === "wheelchair_step_free";

            return (
              <button
                key={profile.code}
                type="button"
                onClick={() => onSelectProfile(profile.code)}
                className={`flex flex-col justify-between rounded-xl border p-4 text-left transition ${
                  active
                    ? "border-blue-400/80 bg-gradient-to-br from-blue-500/20 to-indigo-500/10 shadow-[0_0_24px_rgba(59,130,246,0.22)]"
                    : "border-white/10 bg-black/35 hover:border-white/25 hover:bg-white/[0.05]"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-white">
                      {profile.label_en || profile.code}
                    </span>
                    {isWheelchair && (
                      <span
                        className="rounded-md border border-blue-400/40 bg-blue-500/15 p-1 text-blue-300"
                        title="Step-free level-entry filter"
                      >
                        <WheelchairIcon className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs font-medium text-blue-200/90">
                    {profile.label_ta}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {priorities.map((pill) => (
                    <span
                      key={pill}
                      className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-zinc-300"
                    >
                      {pill}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
