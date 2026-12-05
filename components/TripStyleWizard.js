"use client";

import { useState } from "react";
import {
  BUDGET_OPTIONS,
  SOCIAL_OPTIONS,
  INTEREST_OPTIONS,
  VIBE_OPTIONS,
  STEP_TITLES,
  TOTAL_STEPS,
  DEFAULT_PROFILE,
  normalizeProfile,
} from "@/lib/tripStyle";
import { btnPrimary } from "@/lib/ui";

// The four trip style questions from the design's "Set up your trip" screen:
// one question per step, options as cards, marigold when picked.
//   onSave(profile)  called on the last step
//   onSkip()         optional "Skip for now" / "Cancel" link
export default function TripStyleWizard({
  initial = null,
  onSave,
  onSkip = null,
  skipLabel = "Skip for now",
  headingLevel = "h1",
}) {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState(normalizeProfile(initial ?? DEFAULT_PROFILE));
  const Heading = headingLevel;

  const toggleInterest = (id) =>
    setDraft((p) => {
      const has = p.interests.includes(id);
      const next = has ? p.interests.filter((i) => i !== id) : [...p.interests, id];
      return { ...p, interests: next.length ? next : [id] };
    });

  const options = [
    ["vibe", VIBE_OPTIONS],
    ["budget", BUDGET_OPTIONS],
    ["social", SOCIAL_OPTIONS],
  ][step];

  const card = (on) =>
    `w-full rounded-md border px-[18px] py-3.5 text-left ${
      on ? "border-marigold bg-marigold text-[#132238]" : "border-line bg-surface text-ink hover:border-ink"
    }`;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (step < TOTAL_STEPS - 1) setStep(step + 1);
        else onSave(draft);
      }}
    >
      <div className="flex min-h-11 items-center gap-4">
        {step > 0 && (
          <button
            type="button"
            onClick={() => setStep(step - 1)}
            className="flex min-h-11 items-center gap-1.5 font-semibold text-link"
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M15 6l-6 6 6 6" /></svg>
            Back
          </button>
        )}
        <span className="text-ink-muted">
          Step {step + 1} of {TOTAL_STEPS}
        </span>
        <span className="flex items-center gap-1.5" aria-hidden="true">
          {Array.from({ length: TOTAL_STEPS }, (_, k) => (
            <span
              key={k}
              className={`block h-1.5 rounded-full ${k === step ? "w-7 bg-lagoon" : k < step ? "w-2 bg-[#9CCFCB]" : "w-2 bg-line"}`}
            />
          ))}
        </span>
      </div>

      <Heading className="mt-4 font-display text-[clamp(40px,5vw,56px)] font-extrabold leading-none">
        {STEP_TITLES[step]}
      </Heading>
      <p className="mt-3 leading-relaxed text-ink-muted">
        These answers shape the activity suggestions for this trip. You can
        change them later.
      </p>

      {options && (
        <div role="radiogroup" aria-label={STEP_TITLES[step]} className="mt-6 flex flex-col gap-2.5">
          {options[1].map(({ value, label, description }) => {
            const on = draft[options[0]] === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setDraft((p) => ({ ...p, [options[0]]: value }))}
                className={card(on)}
              >
                <strong className="block">{label}</strong>
                <span className={`mt-1 block text-[15px] leading-normal ${on ? "text-[#3A2A00]" : "text-ink-muted"}`}>
                  {description}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {step === 3 && (
        <>
          <p className="mt-6 flex justify-between text-ink-muted">
            <span>Pick as many as you like.</span>
            <span className="font-semibold text-ink">{draft.interests.length} selected</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {INTEREST_OPTIONS.map((i) => {
              const on = draft.interests.includes(i.id);
              return (
                <button
                  key={i.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleInterest(i.id)}
                  className={`min-h-11 rounded-full border px-3.5 text-[15px] font-semibold ${
                    on ? "border-marigold bg-marigold text-[#132238]" : "border-line bg-surface text-ink hover:border-ink"
                  }`}
                >
                  {i.label}
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        {onSkip ? (
          <button type="button" onClick={onSkip} className="min-h-11 font-semibold text-link underline">
            {skipLabel}
          </button>
        ) : (
          <span />
        )}
        <button type="submit" className={btnPrimary}>
          {step < TOTAL_STEPS - 1 ? "Continue" : "Save preferences"}
        </button>
      </div>
    </form>
  );
}
