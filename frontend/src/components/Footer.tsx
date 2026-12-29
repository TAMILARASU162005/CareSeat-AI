"use client";

import Image from "next/image";
import React, { useState } from "react";

import type { UiLanguage } from "@/types/careseat";

interface FooterProps {
  uiLang: UiLanguage;
  hasLogo?: boolean;
}

export function Footer({ uiLang, hasLogo = false }: FooterProps) {
  const [logoError, setLogoError] = useState(false);

  return (
    <footer className="mt-auto border-t border-white/10 bg-black/70 px-4 py-6 pb-28 sm:px-6 sm:pb-24 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 sm:flex-row">
        <div className="flex items-center gap-3">
          {hasLogo && !logoError && (
            <div className="relative h-10 w-12 shrink-0 overflow-hidden rounded-lg border border-amber-400/30 bg-black">
              <Image
                src="/careseat-logo.png"
                alt="CareSeat AI"
                fill
                sizes="48px"
                className="object-contain p-0.5"
                onError={() => setLogoError(true)}
              />
            </div>
          )}
          <div>
            <p className="text-sm font-bold text-white">
              CareSeat <span className="text-amber-300">AI</span>
            </p>
            <p className="text-[11px] text-zinc-400">
              {uiLang === "ta"
                ? "சினிமா இருக்கை சௌகரிய வழிகாட்டி · கோயம்புத்தூர்"
                : "Cinema Seat Discovery · Coimbatore Ergonomic Guide"}
            </p>
          </div>
        </div>

        <p className="text-center text-[11px] text-zinc-500 sm:text-right">
          {uiLang === "ta"
            ? "BookMyShow நேரடி இணைப்பு மட்டுமே — கட்டணம் மற்றும் டிக்கெட் முன்பதிவு BookMyShow-ல் நடைபெறும்."
            : "Direct BookMyShow deep-link handoff only — zero in-app ticket pricing or payment storage."}
        </p>
      </div>
    </footer>
  );
}
