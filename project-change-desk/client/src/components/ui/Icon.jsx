// A small set of line icons drawn as inline SVG (24x24 grid, 1.75px stroke).
// Usage: <Icon name="bell" />. Icons are decorative (aria-hidden), so always
// pair them with visible text or an aria-label on the surrounding control.
const PATHS = {
  logo: ['M4 7h10', 'M4 12h16', 'M4 17h7', 'M17 15l2 2 3-4'],
  dashboard: ['M3.5 3.5h7v8h-7z', 'M13.5 3.5h7v5h-7z', 'M13.5 11.5h7v9h-7z', 'M3.5 14.5h7v6h-7z'],
  folder: ['M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z'],
  review: ['M9 3.5h6v3H9z', 'M7.5 5H6a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 6 21h12a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 18 5h-1.5', 'M9 13.5l2 2 4-4'],
  approved: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M8.5 12.5l2.5 2.5 4.5-5.5'],
  bell: ['M6 9a6 6 0 1 1 12 0c0 6 2.5 8 2.5 8h-17S6 15 6 9z', 'M10 20.5a2.2 2.2 0 0 0 4 0'],
  users: ['M15.5 20v-1.5a3.5 3.5 0 0 0-3.5-3.5H6.5A3.5 3.5 0 0 0 3 18.5V20', 'M9.25 11.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5z', 'M21 20v-1.5a3.5 3.5 0 0 0-2.6-3.4', 'M15.5 5.1a3.25 3.25 0 0 1 0 6.3'],
  upload: ['M12 15.5V4', 'M7.5 8.5L12 4l4.5 4.5', 'M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15'],
  file: ['M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8z', 'M14 3.5V8h4.5', 'M9 13h6', 'M9 16.5h4'],
  'arrow-right': ['M5 12h14', 'M13 6l6 6-6 6'],
  'arrow-left': ['M19 12H5', 'M11 6l-6 6 6 6'],
  x: ['M6 6l12 12', 'M18 6L6 18'],
  menu: ['M4 6.5h16', 'M4 12h16', 'M4 17.5h16'],
  logout: ['M9.5 20.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5h3.5', 'M15.5 16.5L20 12l-4.5-4.5', 'M20 12H9.5'],
  alert: ['M12 4l9 16H3z', 'M12 10v4.5', 'M12 17.5v.01'],
  info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 11v5.5', 'M12 7.75v.01'],
  check: ['M5 12.5l4.5 4.5L19 7'],
  'check-circle': ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M8.5 12.5l2.5 2.5 4.5-5.5'],
  'x-circle': ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M9.5 9.5l5 5', 'M14.5 9.5l-5 5'],
  clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7.5V12l3 2'],
  'chevron-down': ['M6 9l6 6 6-6'],
  'chevron-right': ['M9 6l6 6-6 6'],
  'chevron-up': ['M6 15l6-6 6 6'],
  sparkle: ['M12 3.5l1.9 5.1L19 10.5l-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z', 'M19 16v4', 'M17 18h4'],
  compare: ['M7 4v13', 'M4 14l3 3 3-3', 'M17 20V7', 'M14 10l3-3 3 3'],
  eye: ['M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  shield: ['M12 3.5l7.5 3v5.5c0 4.5-3.2 7.5-7.5 8.5-4.3-1-7.5-4-7.5-8.5V6.5z', 'M9 12l2 2 4-4'],
  'shield-alert': ['M12 3.5l7.5 3v5.5c0 4.5-3.2 7.5-7.5 8.5-4.3-1-7.5-4-7.5-8.5V6.5z', 'M12 8.5v4', 'M12 15.5v.01'],
  refresh: ['M19.5 11a7.5 7.5 0 0 0-13.9-3.5', 'M4.5 4v4h4', 'M4.5 13a7.5 7.5 0 0 0 13.9 3.5', 'M19.5 20v-4h-4'],
  inbox: ['M3.5 13.5l2.7-7.2A1.5 1.5 0 0 1 7.6 5.5h8.8a1.5 1.5 0 0 1 1.4.8l2.7 7.2V18a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z', 'M3.5 13.5H8l1 2.5h6l1-2.5h4.5'],
  building: ['M4.5 20.5V5.5l7-2.5v17.5', 'M11.5 20.5V9l8 3v8.5', 'M2.5 20.5h19', 'M7.5 8h1', 'M7.5 11.5h1', 'M7.5 15h1', 'M14.5 14h1', 'M14.5 17h1'],
  quote: ['M5 11h4v6H4v-5a6 6 0 0 1 3-5', 'M15 11h4v6h-5v-5a6 6 0 0 1 3-5'],
  tag: ['M3.5 12.3V4.5a1 1 0 0 1 1-1h7.8l8.2 8.2a1.5 1.5 0 0 1 0 2.1l-6.2 6.2a1.5 1.5 0 0 1-2.1 0z', 'M8 8h.01'],
  'mail-open': ['M3.5 9.5L12 4l8.5 5.5v9A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5z', 'M3.5 9.5l8.5 5.5 8.5-5.5'],
  lock: ['M6 10.5h12a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 18 20.5H6A1.5 1.5 0 0 1 4.5 19v-7A1.5 1.5 0 0 1 6 10.5z', 'M8 10.5V7.5a4 4 0 0 1 8 0v3'],
  plus: ['M12 5v14', 'M5 12h14'],
  minus: ['M5 12h14'],
  external: ['M14 4.5h5.5V10', 'M19.5 4.5L11 13', 'M18 14.5v4a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6h4'],
};

export default function Icon({ name, className = '', title, ...rest }) {
  const paths = PATHS[name];
  if (!paths) return null;
  return (
    <svg
      className={`icon ${className}`.trim()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : 'true'}
      role={title ? 'img' : undefined}
      focusable="false"
      {...rest}
    >
      {title && <title>{title}</title>}
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
