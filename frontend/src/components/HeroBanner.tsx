"use client";

import Image from "next/image";
import React, { useState } from "react";

import type { UiLanguage } from "@/types/careseat";

interface HeroBannerProps {
  uiLang: UiLanguage;
  hasLogo?: boolean;
}

export function HeroBanner({ uiLang, hasLogo = false }: HeroBannerProps) {
  const [logoError, setLogoError] = useState(false);

  return (
    <section className="relative overflow-hidden rounded-2xl border border-amber-400/20 bg-gradient-to-br from-black via-[#0a0c14] to-[#0f1320] p-5 shadow-[0_0_40px_rgba(245,158,11,0.08)] sm:p-6">
      <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
          {hasLogo && !logoError && (
            <div className="relative h-24 w-28 shrink-0 overflow-hidden rounded-2xl border border-amber-400/35 bg-black p-1 shadow-[0_0_28px_rgba(245,158,11,0.2)] sm:h-28 sm:w-32">
              <Image
                src="/careseat-logo.png"
                alt="CareSeat AI — Cinema Seat Discovery"
                fill
                sizes="128px"
                priority
                className="object-contain"
                onError={() => setLogoError(true)}
              />
            </div>
          )}

          <div className="max-w-xl">
            <span className="inline-block rounded-full border border-amber-400/35 bg-amber-500/10 px-3 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-200">
              Coimbatore Cinema Seat Discovery
            </span>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-white sm:text-2xl">
              {uiLang === "ta"
                ? "உங்கள் கழுத்து, முதுகு & பார்வை சௌகரியத்திற்கேற்ற சிறந்த இருக்கை"
                : "Every Angle. Pure Comfort."}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400 sm:text-sm">
              {uiLang === "ta"
                ? "படத்தைத் தேர்வு செய்யுங்கள் → ஓடும் திரையரங்கைப் பாருங்கள் → காட்சி நேரத்தைத் தொட்டு இருக்கை மதிப்பீட்டை அறிந்து BookMyShow-ல் பதிவு செய்யுங்கள்."
                : "Pick a movie, see running Coimbatore theatres, choose Today or Tomorrow show timings, preview ergonomic comfort + 3D sightlines, and jump directly to BookMyShow."}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
