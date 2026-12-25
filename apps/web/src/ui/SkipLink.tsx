/** Hash routing owns the URL fragment, so this moves focus directly. */
export function SkipLink() {
  return (
    <button type="button" className="skip" onClick={() => document.getElementById('main')?.focus()}>
      Skip to main content
    </button>
  );
}
