export type User = {
  id: number;
  username: string;
  mac: string | null;
  last_mac: string | null;
  last_ip: string | null;
  role: "admin" | "member";
  status: "pending" | "approved" | "blocked";
  created_at: number;
  last_seen: number | null;
};
export type FormState = { ok?: string; error?: string };
export type Event = {
  id: number; title: string; date: string; end_date: string;
  time: string | null; details: string; username: string | null;
};
export type Note = {
  id: number; title: string; body: string; important: number;
  user_id: number | null; username: string | null; updated_at: number;
};
export type App = { id: number; name: string; url: string; description: string; embed: number };
export type Message = {
  id: number; user_id: number | null; username: string | null; body: string; created_at: number;
};
export type Stats = {
  host: string; os: string; ip: string | null; uptime: number;
  cpu: { percent: number | null; cores: number; model: string };
  memory: { used: number; total: number };
  // null while the first reading is still running
  disks: { mount: string; used: number; size: number }[] | null;
  // undefined: still reading. null: this machine has no readable sensor.
  temperature?: number | null;
  online: string[];
  devices: { ip: string; mac?: string; owner: string | null }[];
};
