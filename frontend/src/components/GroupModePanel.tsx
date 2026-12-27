"use client";

import React from "react";

import { CheckIcon, UsersIcon } from "@/components/Icons";
import type {
  ComfortProfile,
  GroupMemberInput,
  GroupRecommendation,
  ScoreGroupResponse,
  UiLanguage,
} from "@/types/careseat";

interface GroupModePanelProps {
  uiLang: UiLanguage;
  profiles: ComfortProfile[];
  members: GroupMemberInput[];
  groupData: ScoreGroupResponse | null;
  loading: boolean;
  error: string | null;
  selectedSeatLabels: string[];
  onChangeGroupSize: (size: number) => void;
  onChangeMemberProfile: (index: number, profileCode: string) => void;
  onApplyGroup: (group: GroupRecommendation) => void;
}

export function GroupModePanel({
  uiLang,
  profiles,
  members,
  groupData,
  loading,
  error,
  selectedSeatLabels,
  onChangeGroupSize,
  onChangeMemberProfile,
  onApplyGroup,
}: GroupModePanelProps) {
  const activeKey = [...selectedSeatLabels].sort().join(",");

  return (
    <section className="rounded-2xl border border-cyan-400/30 bg-gradient-to-br from-cyan-500/[0.08] via-black/40 to-emerald-500/[0.06] p-5 backdrop-blur-xl sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-white sm:text-lg">
            <UsersIcon className="h-5 w-5 text-cyan-300" />
            <span>
              {uiLang === "ta"
                ? "குழு / குடும்ப இணைந்த சௌகரிய இருக்கைகள் (2–4 பேர்)"
                : "Group / Family Combined Comfort Seat Finder (2–4 Seats)"}
            </span>
          </h3>
          <p className="mt-0.5 text-xs text-zinc-400">
            {uiLang === "ta"
              ? "நடைபாதையைத் தாண்டாமல் அருகருகே உள்ள சிறந்த இருக்கை தொகுப்புகளைக் கண்டறிகிறது."
              : "Finds contiguous side-by-side seats without crossing aisles, pairing wheelchair + companion bays automatically."}
          </p>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/45 p-1">
          {[2, 3, 4].map((count) => (
            <button
              key={count}
              type="button"
              onClick={() => onChangeGroupSize(count)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                members.length === count
                  ? "bg-cyan-500 text-zinc-950 shadow-[0_0_16px_rgba(34,211,238,0.4)]"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              {count} Seats
            </button>
          ))}
        </div>
      </div>

      {/* Per-Member Profile Selectors */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {members.map((member, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-white/10 bg-black/40 p-3"
          >
            <label
              htmlFor={`group-member-${idx}`}
              className="block text-[11px] font-semibold uppercase tracking-wider text-cyan-200"
            >
              {member.label}
            </label>
            <select
              id={`group-member-${idx}`}
              value={member.profile_code}
              onChange={(e) => onChangeMemberProfile(idx, e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0a0d14] px-2.5 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
            >
              {profiles.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label_en || p.code}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>

      {/* Group Recommendations */}
      {loading ? (
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-xl border border-white/10 bg-white/[0.04]"
            />
          ))}
        </div>
      ) : error ? (
        <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      ) : groupData && groupData.top_groups.length === 0 ? (
        <div className="mt-4 rounded-xl border border-amber-400/35 bg-amber-500/10 p-4 text-xs text-amber-100">
          {groupData.note_ta ||
            "No contiguous non-aisle seat block fits all member constraints on this screen."}
        </div>
      ) : groupData ? (
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {groupData.top_groups.map((grp) => {
            const grpKey = [...grp.seat_labels].sort().join(",");
            const selected = activeKey === grpKey;

            return (
              <div
                key={grp.rank}
                className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                  selected
                    ? "border-cyan-300 bg-cyan-500/20 shadow-[0_0_24px_rgba(34,211,238,0.28)]"
                    : grp.rank === 1
                    ? "border-emerald-400/45 bg-emerald-500/[0.08]"
                    : "border-white/10 bg-black/40"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-200">
                      #{grp.rank} Combined Match
                    </span>
                    <span className="font-mono text-lg font-bold text-white">
                      {grp.combined_score.toFixed(1)}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {grp.seat_labels.map((lbl) => (
                      <span
                        key={lbl}
                        className="rounded-md border border-white/20 bg-white/10 px-2 py-0.5 font-mono text-xs font-bold text-white"
                      >
                        {lbl}
                      </span>
                    ))}
                    <span className="text-[11px] text-zinc-400">
                      (Row {grp.row_label})
                    </span>
                  </div>

                  <ul className="mt-3 space-y-1.5">
                    {grp.assignments.map((assign, aIdx) => (
                      <li
                        key={aIdx}
                        className="rounded-lg border border-white/10 bg-black/35 px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between text-zinc-200">
                          <span>
                            <strong className="text-cyan-200">
                              {assign.member_label}
                            </strong>{" "}
                            →{" "}
                            <span className="font-mono font-bold text-white">
                              {assign.seat_label}
                            </span>
                          </span>
                          <span className="font-mono font-semibold text-emerald-300">
                            {assign.score.toFixed(1)}
                          </span>
                        </div>
                        {assign.reasons_ta[0] && (
                          <p className="mt-0.5 truncate text-[10px] text-zinc-400">
                            {assign.reasons_ta[0]}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onApplyGroup(grp)}
                  className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    selected
                      ? "border border-emerald-400 bg-emerald-500 text-zinc-950"
                      : "bg-cyan-500 text-zinc-950 hover:bg-cyan-400"
                  }`}
                >
                  {selected && <CheckIcon className="h-3.5 w-3.5" />}
                  <span>
                    {selected
                      ? "Group Selected for BookMyShow"
                      : `Select Seats (${grp.seat_labels.join(", ")})`}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
