/* Mehnty app - client-side data store (localStorage) */

export type Role = 'customer' | 'technician' | 'admin';
export type Status = 'open' | 'accepted' | 'in_progress' | 'done' | 'cancelled';

export interface User {
  id: string;
  role: Role;
  name: string;
  phone: string;
  pass: string;
  area: string;
  active: boolean;
  createdAt: string;
}

export interface ReqEvent {
  status: Status;
  at: string;
  by: string;
}

export interface Req {
  id: string;
  code: string;
  customerId: string;
  category: string;
  description: string;
  address: string;
  urgency: string;
  status: Status;
  technicianId: string | null;
  createdAt: string;
  updatedAt: string;
  events: ReqEvent[];
  photos?: string[];
  geo?: { lat: number; lng: number; acc?: number };
}

export interface DB {
  v: number;
  users: User[];
  requests: Req[];
  session: string | null;
}

const KEY = 'mehnty.app.v1';
const SALT = 'mehnty::v1::';

function hash(s: string): string {
  let h = 5381;
  const t = SALT + s;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) >>> 0;
  let g = 52711;
  for (let i = t.length - 1; i >= 0; i--) g = ((g << 5) + g + t.charCodeAt(i)) >>> 0;
  return h.toString(36) + '.' + g.toString(36);
}

export function uid(prefix = 'u'): string {
  return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function emptyDB(): DB {
  const admin: User = {
    id: 'u_admin',
    role: 'admin',
    name: 'Mehnty Admin',
    phone: '01000000000',
    pass: hash('admin1234'),
    area: '',
    active: true,
    createdAt: new Date().toISOString(),
  };
  return { v: 1, users: [admin], requests: [], session: null };
}

function load(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      const fresh = emptyDB();
      localStorage.setItem(KEY, JSON.stringify(fresh));
      return fresh;
    }
    const parsed = JSON.parse(raw) as DB;
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.users)) {
      const fresh = emptyDB();
      localStorage.setItem(KEY, JSON.stringify(fresh));
      return fresh;
    }
    return parsed;
  } catch (e) {
    return emptyDB();
  }
}

let db: DB = load();
const subs = new Set<() => void>();

export function subscribe(fn: () => void): () => void {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

export function getDB(): DB {
  return db;
}

function commit(next: DB) {
  db = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch (e) {
    /* storage full or blocked - keep the in-memory copy */
  }
  subs.forEach((f) => f());
}

/* ---------- reads ---------- */

export function currentUser(): User | null {
  if (!db.session) return null;
  const u = db.users.find((x) => x.id === db.session);
  return u && u.active ? u : null;
}

export function userById(id: string | null): User | null {
  if (!id) return null;
  return db.users.find((u) => u.id === id) || null;
}

export function requestById(id: string): Req | null {
  return db.requests.find((r) => r.id === id) || null;
}

export function nextCode(): string {
  const n = 1001 + db.requests.length;
  return 'MH-' + n;
}

/* ---------- auth ---------- */

const PHONE_RE = /^(\+?20)?0?1[0-9]{9}$/;

export function normalizePhone(raw: string): string {
  return raw.replace(/[\s\-()]/g, '');
}

export function signUp(input: {
  role: Role;
  name: string;
  phone: string;
  password: string;
  area?: string;
}): { ok: boolean; error?: string } {
  const name = input.name.trim();
  const phone = normalizePhone(input.phone);
  if (name.length < 2) return { ok: false, error: 'name' };
  if (!PHONE_RE.test(phone)) return { ok: false, error: 'phone' };
  if (input.password.length < 6) return { ok: false, error: 'password' };
  if (db.users.some((u) => u.phone === phone)) return { ok: false, error: 'exists' };
  const user: User = {
    id: uid(),
    role: input.role,
    name,
    phone,
    pass: hash(input.password),
    area: (input.area || '').trim(),
    active: true,
    createdAt: new Date().toISOString(),
  };
  commit({ ...db, users: [...db.users, user], session: user.id });
  return { ok: true };
}

export function signIn(phoneRaw: string, password: string): { ok: boolean; error?: string } {
  const phone = normalizePhone(phoneRaw);
  const user = db.users.find((u) => u.phone === phone);
  if (!user) return { ok: false, error: 'nouser' };
  if (user.pass !== hash(password)) return { ok: false, error: 'wrongpass' };
  if (!user.active) return { ok: false, error: 'suspended' };
  commit({ ...db, session: user.id });
  return { ok: true };
}

export function signOut() {
  commit({ ...db, session: null });
}

/* ---------- requests ---------- */

export function createRequest(input: {
  category: string;
  description: string;
  address: string;
  urgency: string;
  photos?: string[];
  geo?: { lat: number; lng: number; acc?: number };
}): { ok: boolean; error?: string; id?: string } {
  const me = currentUser();
  if (!me || me.role !== 'customer') return { ok: false, error: 'auth' };
  if (!input.category) return { ok: false, error: 'category' };
  if (input.description.trim().length < 5) return { ok: false, error: 'description' };
  if (input.address.trim().length < 3) return { ok: false, error: 'address' };
  const now = new Date().toISOString();
  const req: Req = {
    id: uid('r'),
    code: nextCode(),
    customerId: me.id,
    category: input.category,
    description: input.description.trim(),
    address: input.address.trim(),
    urgency: input.urgency,
    status: 'open',
    technicianId: null,
    createdAt: now,
    updatedAt: now,
    events: [{ status: 'open', at: now, by: me.name }],
    photos: input.photos || [],
    geo: input.geo,
  };
  commit({ ...db, requests: [req, ...db.requests] });
  return { ok: true, id: req.id };
}

function patch(id: string, fn: (r: Req) => Req): boolean {
  const idx = db.requests.findIndex((r) => r.id === id);
  if (idx < 0) return false;
  const requests = db.requests.slice();
  requests[idx] = fn(requests[idx]);
  commit({ ...db, requests });
  return true;
}

export function acceptRequest(id: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me || me.role !== 'technician') return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  if (r.status !== 'open') return { ok: false, error: 'taken' };
  const now = new Date().toISOString();
  patch(id, (x) => ({
    ...x,
    status: 'accepted',
    technicianId: me.id,
    updatedAt: now,
    events: [...x.events, { status: 'accepted', at: now, by: me.name }],
  }));
  return { ok: true };
}

export function updateStatus(id: string, status: Status): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  const isOwnerTech = me.role === 'technician' && r.technicianId === me.id;
  if (!isOwnerTech && me.role !== 'admin') return { ok: false, error: 'auth' };
  const now = new Date().toISOString();
  patch(id, (x) => ({
    ...x,
    status,
    updatedAt: now,
    events: [...x.events, { status, at: now, by: me.name }],
  }));
  return { ok: true };
}

export function cancelRequest(id: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  const allowed = me.role === 'admin' || r.customerId === me.id;
  if (!allowed) return { ok: false, error: 'auth' };
  if (r.status === 'done' || r.status === 'cancelled') return { ok: false, error: 'closed' };
  return updateStatus(id, 'cancelled');
}

export function setRequestPhotos(id: string, photos: string[]): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  if (r.customerId !== me.id && me.role !== 'admin') return { ok: false, error: 'auth' };
  patch(id, (x) => ({ ...x, photos }));
  return { ok: true };
}

export function setUserActive(id: string, active: boolean): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me || me.role !== 'admin') return { ok: false, error: 'auth' };
  const users = db.users.map((u) => (u.id === id ? { ...u, active } : u));
  commit({ ...db, users });
  return { ok: true };
}

/* ---------- account ---------- */

export function updateProfile(input: { name: string; phone: string; area?: string }): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const name = input.name.trim();
  const phone = normalizePhone(input.phone);
  if (name.length < 2) return { ok: false, error: 'name' };
  if (!PHONE_RE.test(phone)) return { ok: false, error: 'phone' };
  if (db.users.some((u) => u.id !== me.id && u.phone === phone)) return { ok: false, error: 'exists' };
  const area = (input.area === undefined ? me.area : input.area).trim();
  const users = db.users.map((u) => (u.id === me.id ? { ...u, name, phone, area } : u));
  commit({ ...db, users });
  return { ok: true };
}

export function changePassword(current: string, next: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  if (me.pass !== hash(current)) return { ok: false, error: 'wrongpass' };
  if (next.length < 6) return { ok: false, error: 'password' };
  if (next === current) return { ok: false, error: 'samepass' };
  const users = db.users.map((u) => (u.id === me.id ? { ...u, pass: hash(next) } : u));
  commit({ ...db, users });
  return { ok: true };
}

export function resetAll() {
  try {
    localStorage.removeItem(KEY);
  } catch (e) {
    /* ignore */
  }
  commit(emptyDB());
}

/* ---------- helpers ---------- */

export function fmtDate(iso: string, lang: string): string {
  const d = new Date(iso);
  const loc = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  try {
    return new Intl.DateTimeFormat(loc, {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
  } catch (e) {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}
