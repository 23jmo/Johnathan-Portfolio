import { NextResponse } from "next/server";

export const runtime = "edge";

interface GoogleCalendarEvent {
  id: string;
  summary?: string;
  status?: string;
  transparency?: string;
  colorId?: string;
  htmlLink?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  attendees?: Array<{ self?: boolean; responseStatus?: string }>;
}

interface GoogleCalendarResponse {
  items?: GoogleCalendarEvent[];
  nextPageToken?: string;
}

async function getAccessToken() {
  const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_CALENDAR_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) return null;

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });

  if (!response.ok) throw new Error("Google Calendar authorization failed");
  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) throw new Error("Google Calendar returned no token");
  return data.access_token;
}

export async function GET() {
  const calendarId = process.env.GOOGLE_CALENDAR_ID;
  const apiKey = process.env.GOOGLE_CALENDAR_API_KEY;
  const hasOAuth = Boolean(
    process.env.GOOGLE_CALENDAR_CLIENT_ID &&
      process.env.GOOGLE_CALENDAR_CLIENT_SECRET &&
      process.env.GOOGLE_CALENDAR_REFRESH_TOKEN
  );

  if (!calendarId || (!apiKey && !hasOAuth)) {
    return NextResponse.json({ configured: false, events: [] });
  }

  try {
    const accessToken = hasOAuth ? await getAccessToken() : null;
    const now = Date.now();
    const params = new URLSearchParams({
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "100",
      timeMin: new Date(now - 18 * 60 * 60 * 1000).toISOString(),
      timeMax: new Date(now + 8 * 24 * 60 * 60 * 1000).toISOString(),
    });
    if (apiKey && !accessToken) params.set("key", apiKey);

    const response = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params}`,
      {
        headers: accessToken
          ? { authorization: `Bearer ${accessToken}` }
          : undefined,
        next: { revalidate: 300 },
      }
    );

    if (!response.ok) throw new Error("Google Calendar events request failed");
    const data = (await response.json()) as GoogleCalendarResponse;
    const showTitles = process.env.GOOGLE_CALENDAR_SHOW_TITLES === "true";
    const timezone = process.env.GOOGLE_CALENDAR_TIMEZONE || "America/Chicago";

    const events = (data.items ?? [])
      .filter((event) => {
        const self = event.attendees?.find((attendee) => attendee.self);
        return (
          event.status !== "cancelled" &&
          event.transparency !== "transparent" &&
          self?.responseStatus !== "declined" &&
          event.start &&
          event.end
        );
      })
      .map((event) => ({
        id: event.id,
        title: showTitles ? event.summary || "Untitled event" : "Busy",
        start: event.start?.dateTime || event.start?.date,
        end: event.end?.dateTime || event.end?.date,
        allDay: Boolean(event.start?.date),
        colorId: event.colorId || null,
        url: showTitles ? event.htmlLink || null : null,
      }));

    return NextResponse.json(
      {
        configured: true,
        detailsVisible: showTitles,
        timezone,
        events,
      },
      {
        headers: {
          "cache-control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      }
    );
  } catch (error) {
    console.error("Calendar API error", error);
    return NextResponse.json(
      { configured: true, error: "Calendar is temporarily unavailable", events: [] },
      { status: 502 }
    );
  }
}
