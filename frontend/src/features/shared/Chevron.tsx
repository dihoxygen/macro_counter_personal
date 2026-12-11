/** Points down on something that opens in place, and turns over while it is open (styles.css, aria-expanded). */
export function Chevron() {
  return (
    <svg aria-hidden="true" className="chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}
