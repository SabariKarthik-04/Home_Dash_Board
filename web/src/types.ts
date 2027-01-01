export type Result = { ok?: string; error?: string; signedIn?: boolean };
export type Me = { id: number; username: string; role: "admin" | "member"; mac: string | null };
export type User = Me & {
  last_mac: string | null; last_ip: string | null; device: string | null;
  status: "pending" | "approved" | "blocked"; created_at: number; last_seen: number | null;
};
export type Task = {
  id: number; title: string; date: string; repeat: "once" | "daily" | "weekly";
  assignee_id: number | null; assignee: string | null;
  on: string; done: boolean; doneBy: string | null; overdue: boolean;
};
export type Person = { id: number; username: string };
export type Event = {
  id: number; title: string; date: string; end_date: string;
  time: string | null; details: string; username: string | null;
};
export type Note = {
  id: number; title: string; body: string; important: number;
  user_id: number | null; username: string | null; updated_at: number;
};
export type App = { id: number; name: string; url: string; description: string; embed: number };
export type Message = { id: number; user_id: number | null; username: string | null; body: string; created_at: number };
export type Stats = {
  host: string; os: string; ip: string | null; uptime: number; isPhone: boolean;
  cpu: { percent: number | null; estimated: boolean; cores: number; model: string };
  memory: { used: number; total: number };
  disks: { mount: string; used: number; size: number }[] | null;
  temperature?: number | null;
  battery: { percent: number; charging: boolean } | null;
  online: string[];
  searching: boolean;
  devices: { ip: string; name: string | null; mac?: string | null; owner: string | null }[];
};
