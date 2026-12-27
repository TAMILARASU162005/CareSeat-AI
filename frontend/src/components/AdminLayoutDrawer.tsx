"use client";

import React, { useState } from "react";

import { CheckIcon, SlidersIcon } from "@/components/Icons";
import { ApiError, saveAuditoriumLayout } from "@/lib/api";
import type { ExactLayoutUpdateRequest, ScoredSeat } from "@/types/careseat";

interface AdminLayoutDrawerProps {
  auditoriumId: string | null;
  screenName: string;
  seats: ScoredSeat[];
  aisleAfterCols: number[];
  onLayoutSaved: () => void;
}

export function AdminLayoutDrawer({
  auditoriumId,
  screenName,
  seats,
  aisleAfterCols,
  onLayoutSaved,
}: AdminLayoutDrawerProps) {
  const [open, setOpen] = useState(false);
  const [syncSecret, setSyncSecret] = useState("");
  const [jsonInput, setJsonInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!auditoriumId) return null;

  const populateFromCurrentGrid = () => {
    const grouped = new Map<string, ScoredSeat[]>();
    for (const seat of seats) {
      const list = grouped.get(seat.row_label) ?? [];
      list.push(seat);
      grouped.set(seat.row_label, list);
    }
    const rows = Array.from(grouped.entries()).map(([row_label, rowSeats]) => ({
      row_label,
      cols: rowSeats
        .sort((a, b) => a.col_index - b.col_index)
        .map((s) => s.col_index),
    }));
    const reclinerRows = Array.from(
      new Set(seats.filter((s) => s.is_recliner).map((s) => s.row_label))
    );
    const levelRow = seats.find((s) => s.is_level_entry)?.row_label ?? null;
    const wheelchairBays = seats
      .filter((s) => s.is_wheelchair_bay)
      .map((s) => s.seat_label);
    const companionSeats = seats
      .filter((s) => s.is_companion_seat)
      .map((s) => s.seat_label);

    const template: ExactLayoutUpdateRequest = {
      rows,
      aisle_after_cols: aisleAfterCols,
      recliner_rows: reclinerRows,
      level_entry_row: levelRow,
      wheelchair_bays: wheelchairBays,
      companion_seats: companionSeats,
    };
    setJsonInput(JSON.stringify(template, null, 2));
    setError(null);
    setSuccessMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!syncSecret.trim()) {
      setError("Enter x-sync-secret to update verified layout.");
      return;
    }

    let parsed: ExactLayoutUpdateRequest;
    try {
      parsed = JSON.parse(jsonInput) as ExactLayoutUpdateRequest;
      if (!parsed || !Array.isArray(parsed.rows) || parsed.rows.length === 0) {
        throw new Error("JSON must include a non-empty rows array.");
      }
    } catch (err) {
      setError(
        err instanceof Error ? `Invalid JSON: ${err.message}` : "Invalid JSON."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await saveAuditoriumLayout(
        auditoriumId,
        syncSecret.trim(),
        parsed
      );
      setSuccessMsg(
        `Saved exact layout (${res.capacity} seats). Badge updated to Exact Mapped Layout!`
      );
      onLayoutSaved();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to save exact layout."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-300 transition hover:text-white"
        >
          <SlidersIcon className="h-4 w-4 text-amber-300" />
          <span>Calibrate Exact Layout (Admin)</span>
          <span className="rounded border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-zinc-400">
            {open ? "Hide" : "Expand"}
          </span>
        </button>

        <span className="text-[11px] text-zinc-500">
          Updates Supabase `auditoriums.layout_json` for {screenName}
        </span>
      </div>

      {open && (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3 border-t border-white/10 pt-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label
                htmlFor="admin-sync-secret"
                className="block text-[11px] font-medium text-zinc-400"
              >
                Admin Sync Secret (`x-sync-secret`)
              </label>
              <input
                id="admin-sync-secret"
                type="password"
                value={syncSecret}
                onChange={(e) => setSyncSecret(e.target.value)}
                placeholder="Enter SYNC_SECRET..."
                className="mt-1 w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white focus:border-blue-400 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={populateFromCurrentGrid}
              className="rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/15"
            >
              Load Current Grid JSON Template
            </button>
          </div>

          <div>
            <label
              htmlFor="admin-layout-json"
              className="block text-[11px] font-medium text-zinc-400"
            >
              Exact Verified Row Layout JSON (`rows`, `aisle_after_cols`, `recliner_rows`, `level_entry_row`, `wheelchair_bays`, `companion_seats`)
            </label>
            <textarea
              id="admin-layout-json"
              rows={7}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='{"rows":[{"row_label":"A","seats":12}],"aisle_after_cols":[2,10]}'
              className="mt-1 w-full rounded-xl border border-white/15 bg-black/60 p-3 font-mono text-xs text-zinc-100 focus:border-blue-400 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 p-3 text-xs text-emerald-200">
              <CheckIcon className="h-4 w-4 text-emerald-300" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Save Exact Layout"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
