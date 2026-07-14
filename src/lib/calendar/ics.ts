// Minimal RFC 5545 iCalendar builder for a single all-day event. Pure and
// dependency-free so any calendar app (Apple, Google, Outlook) can import the
// file. Unit tested — keep it deterministic (caller supplies dtstamp).

export type CalendarEvent = {
  uid: string;
  title: string;
  description: string;
  date: string; // YYYY-MM-DD — the day the session is scheduled (all-day event)
  dtstamp: string; // UTC stamp, compact form: YYYYMMDDTHHMMSSZ
};

/** Escape a value for a TEXT property (RFC 5545 §3.3.11). */
function escapeText(v: string): string {
  return v
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** Fold a content line to <=75 octets, continuations prefixed with a space. */
function foldLine(line: string): string {
  if (line.length <= 75) return line;
  const chunks: string[] = [];
  let rest = line;
  chunks.push(rest.slice(0, 75));
  rest = rest.slice(75);
  while (rest.length > 74) {
    chunks.push(" " + rest.slice(0, 74));
    rest = rest.slice(74);
  }
  if (rest.length) chunks.push(" " + rest);
  return chunks.join("\r\n");
}

const compact = (ymd: string): string => ymd.replace(/-/g, "");

/** The day after `ymd`, in compact YYYYMMDD form (exclusive all-day DTEND). */
function nextDayCompact(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}${p(dt.getUTCMonth() + 1)}${p(dt.getUTCDate())}`;
}

export function buildIcs(ev: CalendarEvent): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//IronLog//Training//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${ev.uid}`,
    `DTSTAMP:${ev.dtstamp}`,
    `DTSTART;VALUE=DATE:${compact(ev.date)}`,
    `DTEND;VALUE=DATE:${nextDayCompact(ev.date)}`,
    `SUMMARY:${escapeText(ev.title)}`,
    `DESCRIPTION:${escapeText(ev.description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
