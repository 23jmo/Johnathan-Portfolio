"use client";

import { useEffect, useMemo, useState } from "react";
import FadeInOnScroll from "@/components/ui/FadeInOnScroll";

interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  colorId: string | null;
  url: string | null;
}

interface CalendarPayload {
  configured: boolean;
  detailsVisible?: boolean;
  timezone?: string;
  events: CalendarEvent[];
  error?: string;
}

interface CalendarDay {
  key: string;
  weekday: string;
  day: string;
  month: string;
  isToday: boolean;
}

const DEFAULT_TIMEZONE = "America/Chicago";
const EVENT_COLORS = [
  "#5b8def",
  "#7c6df2",
  "#d96aa7",
  "#e68156",
  "#4fae89",
  "#43a4bd",
];

function localDateParts(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

function dateKey(date: Date, timezone: string) {
  const { year, month, day } = localDateParts(date, timezone);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function buildDays(timezone: string): CalendarDay[] {
  const today = localDateParts(new Date(), timezone);
  const todayKey = `${today.year}-${String(today.month).padStart(2, "0")}-${String(today.day).padStart(2, "0")}`;

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.UTC(today.year, today.month - 1, today.day + index, 12));
    const key = date.toISOString().slice(0, 10);
    return {
      key,
      weekday: new Intl.DateTimeFormat("en-US", {
        weekday: "short",
        timeZone: "UTC",
      }).format(date),
      day: new Intl.DateTimeFormat("en-US", {
        day: "numeric",
        timeZone: "UTC",
      }).format(date),
      month: new Intl.DateTimeFormat("en-US", {
        month: "short",
        timeZone: "UTC",
      }).format(date),
      isToday: key === todayKey,
    };
  });
}

function eventColor(event: CalendarEvent) {
  const numericId = Number(event.colorId);
  const index = Number.isFinite(numericId)
    ? Math.abs(numericId) % EVENT_COLORS.length
    : event.id.length % EVENT_COLORS.length;
  return EVENT_COLORS[index];
}

function eventOccursOnDay(
  event: CalendarEvent,
  activeDay: string | undefined,
  timezone: string
) {
  if (!activeDay) return false;
  if (event.allDay) return event.start <= activeDay && event.end > activeDay;

  const startDay = dateKey(new Date(event.start), timezone);
  const endInstant = new Date(new Date(event.end).getTime() - 1);
  const endDay = dateKey(endInstant, timezone);
  return activeDay >= startDay && activeDay <= endDay;
}

function formatTimeRange(event: CalendarEvent, timezone: string) {
  if (event.allDay) return "All day";
  const formatter = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: timezone,
  });
  return `${formatter.format(new Date(event.start))}–${formatter.format(new Date(event.end))}`;
}

export default function CalendarSection() {
  const [payload, setPayload] = useState<CalendarPayload | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const loadCalendar = () => {
      fetch("/api/calendar", { signal: controller.signal })
        .then(async (response) => {
          const data = (await response.json()) as CalendarPayload;
          setPayload(data);
        })
        .catch((error: unknown) => {
          if ((error as { name?: string }).name !== "AbortError") {
            setPayload({
              configured: true,
              events: [],
              error: "Calendar is temporarily unavailable",
            });
          }
        });
    };
    loadCalendar();
    const refreshTimer = window.setInterval(loadCalendar, 5 * 60 * 1000);
    return () => {
      controller.abort();
      window.clearInterval(refreshTimer);
    };
  }, []);

  const timezone = payload?.timezone || DEFAULT_TIMEZONE;
  const days = useMemo(() => buildDays(timezone), [timezone]);
  const activeDay = selectedDay || days[0]?.key;
  const activeDayDetails = days.find((day) => day.key === activeDay);
  const events = useMemo(
    () =>
      (payload?.events ?? []).filter((event) =>
        eventOccursOnDay(event, activeDay, timezone)
      ),
    [activeDay, payload?.events, timezone]
  );

  if (payload && !payload.configured && process.env.NODE_ENV === "production") {
    return null;
  }

  return (
    <FadeInOnScroll>
      <section aria-labelledby="calendar-heading" className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-[0.18em] text-muted">
              Google Calendar
            </p>
            <h2 id="calendar-heading" className="text-xl font-semibold text-balance">
              This week
            </h2>
          </div>
          {payload?.configured && (
            <span className="rounded-full bg-foreground/[0.06] px-2.5 py-1 text-[11px] text-muted shadow-[inset_0_0_0_1px_rgba(0,0,0,0.05)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]">
              {payload.detailsVisible ? "Public details" : "Busy only"}
            </span>
          )}
        </div>

        <div className="overflow-hidden rounded-[22px] bg-foreground/[0.035] p-2 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.06),0_12px_30px_-24px_rgba(0,0,0,0.45)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.09),0_12px_30px_-24px_rgba(0,0,0,0.75)]">
          <div className="grid grid-cols-7 gap-1" role="tablist" aria-label="Days this week">
            {days.map((day) => {
              const selected = day.key === activeDay;
              return (
                <button
                  key={day.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setSelectedDay(day.key)}
                  className={`relative flex min-h-14 min-w-0 flex-col items-center justify-center rounded-[14px] px-1 text-center transition-[background-color,color,box-shadow,scale] active:scale-[0.96] ${
                    selected
                      ? "bg-background text-foreground shadow-[0_5px_16px_-10px_rgba(0,0,0,0.7),inset_0_0_0_1px_rgba(0,0,0,0.05)] dark:shadow-[0_5px_16px_-10px_rgba(0,0,0,0.9),inset_0_0_0_1px_rgba(255,255,255,0.1)]"
                      : "text-muted hover:bg-background/45 hover:text-foreground"
                  }`}
                >
                  <span className="text-[10px] font-medium uppercase tracking-wide">
                    {day.weekday}
                  </span>
                  <span className="mt-0.5 text-sm font-semibold tabular-nums">
                    {day.day}
                  </span>
                  {day.isToday && (
                    <span className="absolute bottom-1 h-1 w-1 rounded-full bg-blue-500" />
                  )}
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            className="mt-2 min-h-28 rounded-[14px] bg-background/72 px-4 py-3 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
          >
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="text-sm font-medium">
                {activeDayDetails?.isToday
                  ? "Today"
                  : `${activeDayDetails?.weekday}, ${activeDayDetails?.month} ${activeDayDetails?.day}`}
              </p>
              {!payload && <span className="text-xs text-muted">Loading…</span>}
            </div>

            {payload && !payload.configured ? (
              <p className="py-5 text-center text-sm text-muted text-pretty">
                Add the Google Calendar environment values to connect this view.
              </p>
            ) : payload?.error ? (
              <p className="py-5 text-center text-sm text-muted">{payload.error}</p>
            ) : events.length === 0 ? (
              <p className="py-5 text-center text-sm text-muted">
                {payload ? "Nothing scheduled." : "Fetching your calendar…"}
              </p>
            ) : (
              <div className="space-y-1.5">
                {events.map((event) => {
                  const content = (
                    <div className="group flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5 transition-[background-color,scale] hover:bg-foreground/[0.04] active:scale-[0.99]">
                      <span
                        aria-hidden
                        className="h-7 w-1 shrink-0 rounded-full"
                        style={{ backgroundColor: eventColor(event) }}
                      />
                      <span className="w-[118px] shrink-0 text-xs text-muted tabular-nums">
                        {formatTimeRange(event, timezone)}
                      </span>
                      <span className="min-w-0 truncate text-sm font-medium">
                        {event.title}
                      </span>
                    </div>
                  );

                  return event.url ? (
                    <a key={event.id} href={event.url} target="_blank" rel="noreferrer">
                      {content}
                    </a>
                  ) : (
                    <div key={event.id}>{content}</div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    </FadeInOnScroll>
  );
}
