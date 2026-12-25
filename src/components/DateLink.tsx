import { datePointForDateLink, type DatePoint } from "../narrative/date-points";
import { formatNarrativeDate } from "../narrative/model";

/**
 * Renders a story date inside an info box. When the date maps to a date point
 * up to Read through (day dates map to their month point; year-only dates map
 * to their year point, or to the earliest point in that year), it renders a clickable button that opens that date
 * card. Dates outside Read through (or without a date point) stay plain text
 * and leak nothing.
 */
export function DateLink({
  date,
  datePoints,
  onDatePointSelect,
  className,
  ariaLabel,
}: {
  date: string;
  datePoints?: readonly DatePoint[];
  onDatePointSelect?: (point: DatePoint) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const label = formatNarrativeDate(date);
  const point =
    datePoints && onDatePointSelect
      ? datePointForDateLink(datePoints, date)
      : null;
  if (!point || !onDatePointSelect) {
    return className ? (
      <span className={className}>{label}</span>
    ) : (
      <>{label}</>
    );
  }
  return (
    <button
      type="button"
      className={className ? `link-button ${className}` : "link-button"}
      aria-label={ariaLabel}
      onClick={() => onDatePointSelect(point)}
    >
      {label}
    </button>
  );
}
