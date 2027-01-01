/**
 * ThaumaturgeEnochianBar.jsx
 * ---------------------------------------------------------------------------
 * Interactive Enochian State & Round Tracker for Thaumaturge:
 *   - Ready -> Enochian Active (3 rounds, or 6 rounds with Enhanced Enochian)
 *           -> Recovery Cooldown (2 rounds; auto-applies Stupefied 1 on entry
 *              with a clear notification badge & auto-clears when Recovery ends!)
 *   - Rendered in Quick Combat HUD (compact) and Spells Tab (full).
 * ---------------------------------------------------------------------------
 */

import React from "react";
import {
  getThaumaturgeActionPreviews,
  getThaumaturgeEnochianState,
  transitionEnochianState
} from "../engine/thaumaturgeMechanics";

export default function ThaumaturgeEnochianBar({
  character,
  activeClass,
  mods = {},
  onUpdateCharacter,
  compact = false
}) {
  const st = getThaumaturgeEnochianState(character, activeClass);
  if (!st.isThaumaturge) return null;

  const previews = getThaumaturgeActionPreviews(character, activeClass, mods);

  const dispatch = (action) => {
    if (typeof onUpdateCharacter !== "function") return;
    onUpdateCharacter((prev) => transitionEnochianState(prev, action));
  };

  const phaseBadge =
    st.phase === "active"
      ? {
          label: `Enochian Active • Rd ${st.currentRound}/${st.maxRounds} (${st.roundsLeft} left)`,
          cls: "border-rose-400/70 bg-rose-500/20 text-rose-100"
        }
      : st.phase === "recovery"
      ? {
          label: `Recovery • ${st.recoveryRoundsLeft} rd${st.recoveryRoundsLeft === 1 ? "" : "s"} left (Stupefied 1)`,
          cls: "border-amber-400/70 bg-amber-500/20 text-amber-100"
        }
      : {
          label: `Enochian Ready (${st.maxRounds} rds)`,
          cls: "border-violet-400/50 bg-violet-500/15 text-violet-100"
        };

  // Active status pills
  const pills = [];
  if (st.isActive) {
    pills.push({
      text: "+2 × Rank Status Dmg (Instant Spells)",
      tone: "border-rose-400/45 bg-rose-500/15 text-rose-100"
    });
    if (st.hasVoidpactPresence) {
      pills.push({
        text: "Voidpact Presence: 30-ft Fear Aura (Damage/Debuff Only)",
        tone: "border-fuchsia-400/45 bg-fuchsia-500/15 text-fuchsia-100"
      });
    }
    if (st.hasScathingStare && previews) {
      pills.push({
        text: `Scathing Stare: ${previews.scathingStare.dice} (1A)`,
        tone: "border-amber-400/40 bg-amber-500/10 text-amber-200"
      });
    }
    if (st.hasBetweenTheLines) {
      pills.push({
        text: "Between the Lines: 15-ft Teleport (Free)",
        tone: "border-sky-400/40 bg-sky-500/10 text-sky-200"
      });
    }
    if (st.hasFoul) {
      pills.push({
        text: "Foul: 10d6 Shadow Chain (Free on Kill)",
        tone: "border-purple-400/45 bg-purple-500/15 text-purple-100"
      });
    }
  } else if (st.isRecovery) {
    pills.push({
      text: "Cannot re-enter Enochian during Recovery (2 rds)",
      tone: "border-amber-500/40 bg-amber-500/10 text-amber-200"
    });
    if (st.hasDangerousMagicks) {
      pills.push({
        text: "Dangerous Magicks: +Rank Status Dmg",
        tone: "border-violet-400/40 bg-violet-500/10 text-violet-200"
      });
    }
  } else {
    if (st.hasDangerousMagicks) {
      pills.push({
        text: "Dangerous Magicks Active: +Rank Status Dmg",
        tone: "border-violet-400/40 bg-violet-500/15 text-violet-200"
      });
    }
    if (st.hasEnhancedEnochian) {
      pills.push({
        text: "Enhanced Enochian (6 Rounds)",
        tone: "border-fuchsia-400/40 bg-fuchsia-500/15 text-fuchsia-200"
      });
    }
  }

  if (compact) {
    return (
      <div
        className={`rounded-lg border px-2.5 py-2 ${
          st.isActive
            ? "border-rose-500/50 bg-rose-950/25"
            : st.isRecovery
            ? "border-amber-500/45 bg-amber-950/20"
            : "border-violet-500/25 bg-slate-950/70"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-violet-300">
              Enochian
            </span>
            <span
              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${phaseBadge.cls}`}
            >
              {phaseBadge.label}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {st.phase === "ready" && (
              <button
                type="button"
                onClick={() => dispatch("enter")}
                className="rounded-md border border-rose-400/60 bg-rose-500/25 px-2 py-0.5 text-[11px] font-bold text-rose-100 transition hover:bg-rose-500/35"
              >
                Enter Enochian (1A)
              </button>
            )}
            {st.isActive && (
              <>
                <button
                  type="button"
                  onClick={() => dispatch("nextRound")}
                  className="rounded-md border border-amber-400/60 bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-100 transition hover:bg-amber-500/30"
                >
                  Next Round
                </button>
                {st.hasCalamity && (
                  <button
                    type="button"
                    onClick={() => dispatch("calamity")}
                    title={`Unleash Calamity (${previews?.calamity?.dice}) and end Enochian`}
                    className="rounded-md border border-fuchsia-400/60 bg-fuchsia-500/20 px-2 py-0.5 text-[11px] font-bold text-fuchsia-100 transition hover:bg-fuchsia-500/30"
                  >
                    Calamity ({previews?.calamity?.dice})
                  </button>
                )}
              </>
            )}
            {st.isRecovery && (
              <button
                type="button"
                onClick={() => dispatch("nextRound")}
                className="rounded-md border border-emerald-400/60 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-100 transition hover:bg-emerald-500/30"
              >
                Next Round
              </button>
            )}
            {st.phase !== "ready" && (
              <button
                type="button"
                onClick={() => dispatch("reset")}
                className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 hover:border-slate-500"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {st.stupefiedNotified && (
          <div className="mt-1.5 flex items-center justify-between gap-2 rounded border border-amber-400/60 bg-amber-500/20 px-2 py-1 text-[10px] font-bold text-amber-100">
            <span>
              ⚠ Stupefied 1 automatically applied for 2 rounds of Enochian Recovery!
            </span>
            <button
              type="button"
              onClick={() => dispatch("dismissStupefiedNotice")}
              className="rounded px-1 text-amber-200 hover:bg-amber-500/30"
              title="Dismiss notification"
            >
              ×
            </button>
          </div>
        )}

        {pills.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1 text-[10px]">
            {pills.slice(0, 3).map((p, idx) => (
              <span
                key={idx}
                className={`rounded border px-1.5 py-0.5 font-medium ${p.tone}`}
              >
                {p.text}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border p-3.5 shadow-sm transition ${
        st.isActive
          ? "border-rose-500/55 bg-gradient-to-r from-rose-950/40 via-slate-900/95 to-slate-900/95"
          : st.isRecovery
          ? "border-amber-500/50 bg-gradient-to-r from-amber-950/35 via-slate-900/95 to-slate-900/95"
          : "border-violet-500/35 bg-gradient-to-r from-violet-950/35 via-slate-900/90 to-slate-900/90"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-violet-300">
              Enochian Void State
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${phaseBadge.cls}`}
            >
              {phaseBadge.label}
            </span>
            {st.hasEnhancedEnochian && (
              <span className="rounded-full border border-fuchsia-400/45 bg-fuchsia-500/15 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200">
                Enhanced Enochian (6 rds)
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            1 Action (Trigger: Turn begins after casting a spell last turn, not Stupefied). Updates live spell damage math &amp; auto-applies Stupefied 1 on Recovery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {st.phase === "ready" && (
            <button
              type="button"
              onClick={() => dispatch("enter")}
              className="rounded-lg border border-rose-400/70 bg-rose-500/25 px-3 py-1.5 text-xs font-extrabold text-rose-100 shadow-sm transition hover:bg-rose-500/35"
            >
              Enter Enochian (1 Action)
            </button>
          )}
          {st.isActive && (
            <>
              <button
                type="button"
                onClick={() => dispatch("nextRound")}
                className="rounded-lg border border-amber-400/70 bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-100 transition hover:bg-amber-500/30"
              >
                Next Round ({st.roundsLeft - 1 > 0 ? `${st.roundsLeft - 1} left` : "→ Recovery"})
              </button>
              {st.hasCalamity && (
                <button
                  type="button"
                  onClick={() => dispatch("calamity")}
                  className="rounded-lg border border-fuchsia-400/70 bg-fuchsia-500/25 px-3 py-1.5 text-xs font-bold text-fuchsia-100 transition hover:bg-fuchsia-500/35"
                >
                  Calamity ({previews?.calamity?.dice} • End)
                </button>
              )}
              <button
                type="button"
                onClick={() => dispatch("end")}
                title="End Enochian early (e.g., fell unconscious) and enter 2-round Recovery"
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-amber-400/60"
              >
                End Early
              </button>
            </>
          )}
          {st.isRecovery && (
            <button
              type="button"
              onClick={() => dispatch("nextRound")}
              className="rounded-lg border border-emerald-400/70 bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-100 transition hover:bg-emerald-500/30"
            >
              Next Round ({st.recoveryRoundsLeft - 1 > 0 ? "1 rd left" : "→ Ready & Clear Stupefied"})
            </button>
          )}
          {st.phase !== "ready" && (
            <button
              type="button"
              onClick={() => dispatch("reset")}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-400 hover:border-slate-500 hover:text-slate-200"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Round Pip Indicator */}
      {st.isActive && (
        <div className="mt-2 flex items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
            Active Rounds:
          </span>
          {Array.from({ length: st.maxRounds }).map((_, i) => {
            const rdNum = i + 1;
            const elapsed = rdNum < st.currentRound;
            const current = rdNum === st.currentRound;
            return (
              <span
                key={rdNum}
                className={`flex h-5 w-5 items-center justify-center rounded-full border font-mono text-[10px] font-extrabold ${
                  current
                    ? "border-rose-300 bg-rose-500 text-white shadow-sm shadow-rose-500/40"
                    : elapsed
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-400/60 line-through"
                    : "border-rose-400/40 bg-slate-950 text-rose-200"
                }`}
              >
                {rdNum}
              </span>
            );
          })}
        </div>
      )}

      {/* First-Round Recovery Stupefied 1 Auto-Applied Alert */}
      {st.stupefiedNotified && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/65 bg-amber-500/20 px-3 py-2 text-xs font-bold text-amber-100">
          <div className="flex items-center gap-2">
            <span className="rounded bg-amber-400/30 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-100">
              Stupefied 1 Applied
            </span>
            <span>
              Enochian subsided — <strong>Stupefied 1</strong> was automatically added to your Conditions for 2 rounds of Recovery!
            </span>
          </div>
          <button
            type="button"
            onClick={() => dispatch("dismissStupefiedNotice")}
            className="rounded border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-100 hover:bg-amber-500/35"
          >
            Got it
          </button>
        </div>
      )}

      {pills.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2">
          {pills.map((p, idx) => (
            <span
              key={idx}
              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${p.tone}`}
            >
              {p.text}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
