// A small group of toggle buttons for filters (e.g. All / Unread).
export default function Segmented({ label, options, value, onChange }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className="segmented__option"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
          {o.count !== undefined && <span className="count-pill count-pill--muted">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}
