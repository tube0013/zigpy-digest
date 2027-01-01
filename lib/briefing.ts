const easternDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "long",
  day: "numeric",
});
const easternPeriod = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  hour12: true,
});

/** Keep the date and AM/PM period tied to the brief, including factual refreshes. */
export function briefingLabel(generatedAt: string): string {
  const date = new Date(generatedAt);
  const period = easternPeriod
    .formatToParts(date)
    .find((p) => p.type === "dayPeriod")!.value;
  return `${easternDate.format(date)} · ${period} brief (Eastern)`;
}
