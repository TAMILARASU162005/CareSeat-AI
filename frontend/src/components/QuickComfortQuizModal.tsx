"use client";

import React, { useState } from "react";

import { SparklesIcon, XIcon } from "@/components/Icons";
import type { UiLanguage } from "@/types/careseat";

interface QuickComfortQuizModalProps {
  uiLang: UiLanguage;
  onApplyCustomWeights: (weights: Record<string, number>, summaryLabel: string) => void;
  onClose: () => void;
}

export function QuickComfortQuizModal({
  uiLang,
  onApplyCustomWeights,
  onClose,
}: QuickComfortQuizModalProps) {
  const [hasNeckPain, setHasNeckPain] = useState(true);
  const [needsLegroomOrStepFree, setNeedsLegroomOrStepFree] = useState(false);
  const [sensitiveTo3DBrightness, setSensitiveTo3DBrightness] = useState(false);

  const handleApply = () => {
    let wNeck = 0.22;
    let wEye = 0.22;
    let wPosture = 0.16;
    let wMobility = 0.14;
    let wDark = 0.16;
    let wAccess = 0.1;

    if (hasNeckPain) {
      wNeck += 0.24;
      wEye += 0.06;
    }
    if (needsLegroomOrStepFree) {
      wPosture += 0.2;
      wMobility += 0.2;
      wAccess += 0.08;
    }
    if (sensitiveTo3DBrightness) {
      wDark += 0.24;
      wEye += 0.14;
    }

    const total = wNeck + wEye + wPosture + wMobility + wDark + wAccess;
    const normalized = {
      neck: Number((wNeck / total).toFixed(3)),
      eye: Number((wEye / total).toFixed(3)),
      posture: Number((wPosture / total).toFixed(3)),
      mobility: Number((wMobility / total).toFixed(3)),
      dark_comfort: Number((wDark / total).toFixed(3)),
      accessibility: Number((wAccess / total).toFixed(3)),
    };

    const tags: string[] = [];
    if (hasNeckPain) tags.push("Neck Care");
    if (needsLegroomOrStepFree) tags.push("Legroom & Step-Free");
    if (sensitiveTo3DBrightness) tags.push("Low Glare / Eye Care");
    if (tags.length === 0) tags.push("Balanced Comfort");

    onApplyCustomWeights(normalized, tags.join(" + "));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0c0e16] p-6 shadow-[0_0_50px_rgba(59,130,246,0.28)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/40 bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-blue-200">
              <SparklesIcon className="h-3.5 w-3.5" />
              3-Question Quick Quiz
            </span>
            <h3 className="mt-2 text-lg font-bold text-white">
              {uiLang === "ta"
                ? "உங்கள் சௌகரியத் தேவையைத் தேர்வு செய்யுங்கள்"
                : "Personalize Your Seat Weights"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 bg-white/[0.05] p-1.5 text-zinc-400 hover:text-white"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <button
            type="button"
            onClick={() => setHasNeckPain((v) => !v)}
            className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition ${
              hasNeckPain
                ? "border-blue-400/75 bg-blue-500/15"
                : "border-white/10 bg-black/35 hover:border-white/25"
            }`}
          >
            <div>
              <p className="text-sm font-semibold text-white">
                1. கழுத்து வலி உள்ளதா? / Neck or Cervical Strain?
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">
                Prioritizes low upward tilt (≤15°) &amp; centered horizontal angle
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                hasNeckPain
                  ? "bg-blue-500 text-white"
                  : "bg-white/10 text-zinc-400"
              }`}
            >
              {hasNeckPain ? "YES" : "NO"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setNeedsLegroomOrStepFree((v) => !v)}
            className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition ${
              needsLegroomOrStepFree
                ? "border-emerald-400/75 bg-emerald-500/15"
                : "border-white/10 bg-black/35 hover:border-white/25"
            }`}
          >
            <div>
              <p className="text-sm font-semibold text-white">
                2. அதிக legroom &amp; Steps இல்லாத entry? / Knee &amp; Mobility?
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">
                Boosts recliners, aisle seats &amp; level-entry walkway rows
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                needsLegroomOrStepFree
                  ? "bg-emerald-500 text-zinc-950"
                  : "bg-white/10 text-zinc-400"
              }`}
            >
              {needsLegroomOrStepFree ? "YES" : "NO"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSensitiveTo3DBrightness((v) => !v)}
            className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition ${
              sensitiveTo3DBrightness
                ? "border-amber-400/75 bg-amber-500/15"
                : "border-white/10 bg-black/35 hover:border-white/25"
            }`}
          >
            <div>
              <p className="text-sm font-semibold text-white">
                3. 3D / Screen brightness கண் எரிச்சல்? / Eye &amp; Glare Sensitivity?
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">
                Avoids exit-LED edge glare seats and keeps ideal 30–50° FOV
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                sensitiveTo3DBrightness
                  ? "bg-amber-400 text-zinc-950"
                  : "bg-white/10 text-zinc-400"
              }`}
            >
              {sensitiveTo3DBrightness ? "YES" : "NO"}
            </span>
          </button>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-semibold text-zinc-300 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="rounded-xl bg-gradient-to-r from-blue-500 to-cyan-500 px-5 py-2 text-xs font-bold text-white shadow-[0_0_20px_rgba(59,130,246,0.4)] hover:brightness-110"
          >
            Apply Custom Scoring
          </button>
        </div>
      </div>
    </div>
  );
}
