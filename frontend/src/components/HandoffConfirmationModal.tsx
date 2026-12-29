"use client";

import React, { useEffect, useState } from "react";

import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  XIcon,
} from "@/components/Icons";
import { UI_COPY } from "@/lib/i18n";
import type { BookMyShowHandoffResponse, UiLanguage } from "@/types/careseat";

interface HandoffConfirmationModalProps {
  uiLang: UiLanguage;
  handoff: BookMyShowHandoffResponse;
  onClose: () => void;
}

function formatDeepLinkBadge(deepLinkType?: string): string | null {
  switch (deepLinkType) {
    case "showtime_deep_link":
      return "Direct Showtime Deep-Link";
    case "movie_coimbatore_buytickets":
      return "Exact Coimbatore Movie Showtimes Link";
    case "movie_coimbatore_event":
      return "Direct BookMyShow Movie Event Link";
    case "venue_showtime_direct":
      return "Direct Selected Theatre Showtimes";
    case "movie_coimbatore_slug":
      return "Direct Coimbatore Movie Link";
    default:
      return null;
  }
}

export function HandoffConfirmationModal({
  uiLang,
  handoff,
  onClose,
}: HandoffConfirmationModalProps) {
  const t = UI_COPY[uiLang];
  const [copied, setCopied] = useState(false);
  const linkBadge = formatDeepLinkBadge(handoff.deep_link_type);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleCopyAgain = async () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(handoff.copy_text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        // Ignore clipboard errors cleanly
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bms-handoff-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-white/15 bg-[#0c0e16] p-6 shadow-[0_0_50px_rgba(59,130,246,0.24)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-3 py-0.5 text-[11px] font-semibold text-emerald-200">
                <CheckIcon className="h-3.5 w-3.5" />
                {t.checklistCopiedBadge}
              </span>
              {linkBadge && (
                <span className="rounded-full border border-blue-400/40 bg-blue-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-blue-200">
                  {linkBadge}
                </span>
              )}
            </div>
            <h3
              id="bms-handoff-title"
              className="mt-2 text-lg font-bold text-white"
            >
              {t.handoffModalTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="rounded-lg border border-white/10 bg-white/[0.05] p-1.5 text-zinc-400 transition hover:text-white"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
          {handoff.notice_ta}
        </p>

        <pre className="mt-4 whitespace-pre-wrap rounded-xl border border-white/10 bg-black/60 p-4 font-mono text-xs leading-relaxed text-zinc-100">
          {handoff.copy_text}
        </pre>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAgain}
              className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition ${
                copied
                  ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                  : "border-white/15 bg-white/10 text-white hover:bg-white/20"
              }`}
            >
              {copied ? (
                <CheckIcon className="h-4 w-4 text-emerald-300" />
              ) : (
                <CopyIcon className="h-4 w-4" />
              )}
              <span>{copied ? t.copiedFeedback : t.copyAgain}</span>
            </button>

            {handoff.venue_bookmyshow_url &&
              handoff.venue_bookmyshow_url !== handoff.bookmyshow_url && (
                <a
                  href={handoff.venue_bookmyshow_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-white/15"
                >
                  <span>Theatre Showtimes</span>
                  <ExternalLinkIcon className="h-3.5 w-3.5" />
                </a>
              )}

            {handoff.movie_bookmyshow_url &&
              handoff.movie_bookmyshow_url !== handoff.bookmyshow_url &&
              handoff.movie_bookmyshow_url !== handoff.venue_bookmyshow_url && (
                <a
                  href={handoff.movie_bookmyshow_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-white/15"
                >
                  <span>Movie Page</span>
                  <ExternalLinkIcon className="h-3.5 w-3.5" />
                </a>
              )}
          </div>

          <a
            href={handoff.bookmyshow_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-blue-500 px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_24px_rgba(244,63,94,0.35)] transition hover:brightness-110"
          >
            <span>{t.proceedToBms}</span>
            <ExternalLinkIcon className="h-4 w-4" />
          </a>
        </div>
      </div>
    </div>
  );
}
