const PATHS = {
  home: "M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5.5h4V20",
  apps: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
  tasks: "M4 6.5 5.5 8 8.5 5M4 13l1.5 1.5L8.5 11.5M4 19.5 5.5 21l3-3M12 6.5h8M12 13h8M12 19.5h8",
  calendar: "M4 6h16v14H4zM4 10.5h16M8.5 3.5V8M15.5 3.5V8",
  notes: "M5 4h14v11l-5 5H5zM14 20v-5h5M8.5 8.5h7M8.5 12h4",
  chat: "M4 5h16v11H11l-4.5 4v-4H4z",
  users: "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.9a3.5 3.5 0 0 1 0 6.2M18 14.6c2.1.8 3.5 2.8 3.5 5.4",
  account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5c0-3.9 3.4-6.5 7.5-6.5s7.5 2.6 7.5 6.5",
  check: "M5 12.5 10 17.5 19 7",
  left: "M14.5 5 8 12l6.5 7",
  right: "M9.5 5 16 12l-6.5 7",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6 6 18",
  file: "M6 3.5h8l4.5 4.5v12.5H6zM13.5 3.5V8.5h5",
  cart: "M3 4.5h2.5l2.3 11h10l2-7.5H6.4M9.5 20a.6.6 0 1 0 0-1.2.6.6 0 0 0 0 1.2M16.5 20a.6.6 0 1 0 0-1.2.6.6 0 0 0 0 1.2",
  bill: "M5.5 3.5h13v17l-2.2-1.5-2.1 1.5-2.2-1.5-2.2 1.5-2.1-1.5-2.2 1.5zM9 8.5h6M9 12.5h6",
  wifi: "M3.5 9.5c5-4.7 12-4.7 17 0M6.5 13c3.2-3 7.8-3 11 0M9.5 16.5c1.5-1.3 3.5-1.3 5 0M12 20h.01",
  out: "M9 5H5v14h4M13 8l4 4-4 4M17 12H9",
} as const;
export type IconName = keyof typeof PATHS;
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
