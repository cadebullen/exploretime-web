"use client";

import { useState } from "react";
import { formatDate, getDaysUntil } from "@/lib/utils";

export default function TripCard({ trip, dayCount, summary = null, onEdit, onDelete }) {
  const daysUntil = getDaysUntil(trip.startDate);
  const daysLeft = getDaysUntil(trip.endDate);
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div
      className="rounded-2xl px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      style={{
        background: "linear-gradient(135deg, #F7A04B 0%, #D9480F 100%)",
      }}
    >
      <div>
        <h1 className="text-3xl font-bold">{trip.destination}</h1>
        <p className="text-white/85 mt-1">
          {formatDate(trip.startDate)} → {formatDate(trip.endDate)} · {dayCount}{" "}
          day{dayCount !== 1 ? "s" : ""}
        </p>
        {summary && (
          <p className="text-sm text-white/85 mt-1">
            {summary.stops} stop{summary.stops === 1 ? "" : "s"} planned
            {summary.emptyDays > 0 &&
              ` · ${summary.emptyDays} day${summary.emptyDays === 1 ? "" : "s"} with nothing yet`}
            {summary.stayingAt && ` · staying at ${summary.stayingAt}`}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={onEdit}
            className="text-xs font-semibold text-white/60 hover:text-white border border-white/25 hover:border-white/50 rounded-lg px-3 py-1.5 transition-colors"
          >
            ✏️ Edit trip
          </button>
          {onDelete &&
            (confirmDelete ? (
              <>
                <span className="text-xs text-white/80">
                  Delete this trip and its plans?
                </span>
                <button
                  onClick={() => {
                    setConfirmDelete(false);
                    onDelete();
                  }}
                  className="text-xs font-semibold text-white bg-red-500/80 hover:bg-red-500 rounded-lg px-3 py-1.5 transition-colors"
                >
                  Delete
                </button>
                <button
                  onClick={() => setConfirmDelete(false)}
                  className="text-xs font-semibold text-white/60 hover:text-white px-2 py-1.5"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                onClick={() => setConfirmDelete(true)}
                className="text-xs font-semibold text-white/60 hover:text-white border border-white/25 hover:border-white/50 rounded-lg px-3 py-1.5 transition-colors"
              >
                🗑 Delete trip
              </button>
            ))}
        </div>
      </div>
      <div className="sm:text-right shrink-0">
        {daysUntil > 0 ? (
          <>
            <p className="text-5xl font-bold leading-none">{daysUntil}</p>
            <p className="text-white/75 text-sm mt-1">
              day{daysUntil === 1 ? "" : "s"} away
            </p>
          </>
        ) : daysUntil === 0 ? (
          <p className="text-2xl font-bold">Starts today</p>
        ) : daysLeft >= 0 ? (
          <p className="text-lg font-semibold">Trip in progress</p>
        ) : (
          <p className="text-lg font-semibold text-white/80">Trip ended</p>
        )}
      </div>
    </div>
  );
}
