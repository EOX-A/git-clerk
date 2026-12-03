const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

/**
 * Format an ISO timestamp or date value into a localized medium-date and
 * short-time string for session lists and headers.
 *
 * @param {string | number | Date | null | undefined} value - Raw timestamp or Date value from session metadata.
 * @returns {string} Localized date-time string, or an empty string when the input is missing or unparseable.
 */
export function formatSessionDate(value) {
  if (!value) return "";

  // Guard against invalid date strings before passing the Date instance to Intl.DateTimeFormat.
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : dateTime.format(date);
}
