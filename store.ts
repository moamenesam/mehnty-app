/* Mehnty app - client-side data store (localStorage) */

export type Role = 'customer' | 'technician' | 'admin';
export type Status = 'open' | 'quoted' | 'approved' | 'in_progress' | 'done' | 'rated' | 'cancelled';

export interface User {
  id: string;
  role: Role;
  name: string;
  phone: string;
  pass: string;
  area: string;
  active: boolean;
  cats?: string[];
  verified?: boolean;
  favs?: string[];
  geo?: { lat: number; lng: number };
  docs?: { idCard?: string; criminal?: string };
  seen?: boolean;
  createdAt: string;
}

export interface Rating {
  stars: number;
  comment?: string;
  at: string;
  by: string;
}

export interface Msg {
  id: string;
  by: string;
  name: string;
  text: string;
  at: string;
}

export interface ReqEvent {
  status: Status;
  at: string;
  by: string;
  kind?: 'status' | 'note';
  text?: string;
  note?: string;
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
  beforePhotos?: string[];
  afterPhotos?: string[];
  price?: number;
  priceNote?: string;
  customerRating?: Rating;
  techRating?: Rating;
  msgs?: Msg[];
  pay?: 'cash' | 'online';
  paid?: boolean;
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
    verified: true,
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
    verified: input.role !== 'technician',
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

export function deleteAccount(): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'nouser' };
  commit({
    ...db,
    users: db.users.filter((u) => u.id !== me.id),
    requests: db.requests.filter((r) => r.customerId !== me.id && r.technicianId !== me.id),
    session: null,
  });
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
  pay?: 'cash' | 'online';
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
    pay: input.pay || 'cash',
    paid: false,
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

/* The customer can change what they asked for while the request is still open,
   i.e. before any technician has quoted on it. */
export function editRequest(
  id: string,
  input: { category: string; description: string; address: string; urgency: string }
): { ok: boolean; error?: string } {
  const me = currentUser();
  const r = requestById(id);
  if (!me || !r) return { ok: false, error: 'auth' };
  if (me.role !== 'customer' || r.customerId !== me.id) return { ok: false, error: 'auth' };
  if (r.status !== 'open') return { ok: false, error: 'state' };
  if (!input.category) return { ok: false, error: 'category' };
  if (input.description.trim().length < 5) return { ok: false, error: 'description' };
  if (input.address.trim().length < 3) return { ok: false, error: 'address' };
  const now = new Date().toISOString();
  patch(id, (x) => ({
    ...x,
    category: input.category,
    description: input.description.trim(),
    address: input.address.trim(),
    urgency: input.urgency,
    updatedAt: now,
    events: [...x.events, { status: 'open' as Status, at: now, by: me.name, kind: 'note' as const, text: 'edited' }],
  }));
  return { ok: true };
}

/* Technician takes the job by quoting a price. */
export function quoteRequest(id: string, price: number, note?: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me || me.role !== 'technician') return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  if (r.status !== 'open') return { ok: false, error: 'taken' };
  if (!me.verified) return { ok: false, error: 'unverified' };
  const amount = Math.round(Number(price));
  if (!isFinite(amount) || amount <= 0) return { ok: false, error: 'price' };
  if (amount > 100000) return { ok: false, error: 'price' };
  const now = new Date().toISOString();
  const cleanNote = (note || '').trim().slice(0, 200);
  patch(id, (x) => ({
    ...x,
    status: 'quoted',
    technicianId: me.id,
    price: amount,
    priceNote: cleanNote || undefined,
    updatedAt: now,
    events: [...x.events, { status: 'quoted', at: now, by: me.name, kind: 'status', text: 'quote' }],
  }));
  return { ok: true };
}

/* Customer accepts the quoted price - only now can the job start. */
export function approveQuote(id: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  if (r.customerId !== me.id) return { ok: false, error: 'auth' };
  if (r.status !== 'quoted') return { ok: false, error: 'state' };
  const now = new Date().toISOString();
  patch(id, (x) => ({
    ...x,
    status: 'approved',
    updatedAt: now,
    events: [...x.events, { status: 'approved', at: now, by: me.name, kind: 'status', text: 'quote_approved' }],
  }));
  return { ok: true };
}

/* Customer turns the price down - the request goes back to open for others. */
export function declineQuote(id: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  if (r.customerId !== me.id) return { ok: false, error: 'auth' };
  if (r.status !== 'quoted') return { ok: false, error: 'state' };
  const now = new Date().toISOString();
  patch(id, (x) => ({
    ...x,
    status: 'open',
    technicianId: null,
    price: undefined,
    priceNote: undefined,
    updatedAt: now,
    events: [...x.events, { status: 'open', at: now, by: me.name, kind: 'status', text: 'quote_declined' }],
  }));
  return { ok: true };
}

/* Customer rates the technician after the job is done. */
export function rateTechnician(id: string, stars: number, comment?: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  if (r.customerId !== me.id) return { ok: false, error: 'auth' };
  if (r.status !== 'done' && r.status !== 'rated') return { ok: false, error: 'state' };
  if (r.customerRating) return { ok: false, error: 'already' };
  const s = Math.round(Number(stars));
  if (!(s >= 1 && s <= 5)) return { ok: false, error: 'stars' };
  const now = new Date().toISOString();
  patch(id, (x) => ({
    ...x,
    status: 'rated',
    customerRating: { stars: s, comment: (comment || '').trim().slice(0, 300) || undefined, at: now, by: me.name },
    updatedAt: now,
    events: [...x.events, { status: 'rated', at: now, by: me.name, kind: 'note', text: 'rated_technician' }],
  }));
  return { ok: true };
}

/* Technician rates the customer after the job is done. */
export function rateCustomer(id: string, stars: number, comment?: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  const isOwnerTech = me.role === 'technician' && r.technicianId === me.id;
  if (!isOwnerTech) return { ok: false, error: 'auth' };
  if (r.status !== 'done' && r.status !== 'rated') return { ok: false, error: 'state' };
  if (r.techRating) return { ok: false, error: 'already' };
  const s = Math.round(Number(stars));
  if (!(s >= 1 && s <= 5)) return { ok: false, error: 'stars' };
  const now = new Date().toISOString();
  patch(id, (x) => ({
    ...x,
    techRating: { stars: s, comment: (comment || '').trim().slice(0, 300) || undefined, at: now, by: me.name },
    updatedAt: now,
    events: [...x.events, { status: x.status, at: now, by: me.name, kind: 'note', text: 'rated_customer' }],
  }));
  return { ok: true };
}

/* Average rating for a person, computed from stored ratings only. */
export function ratingOf(userId: string): { avg: number; count: number } {
  const stars: number[] = [];
  for (const r of db.requests) {
    if (r.technicianId === userId && r.customerRating) stars.push(r.customerRating.stars);
    if (r.customerId === userId && r.techRating) stars.push(r.techRating.stars);
  }
  if (!stars.length) return { avg: 0, count: 0 };
  const sum = stars.reduce((a, b) => a + b, 0);
  return { avg: Math.round((sum / stars.length) * 10) / 10, count: stars.length };
}

export function updateStatus(id: string, status: Status): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  const isOwnerTech = me.role === 'technician' && r.technicianId === me.id;
  if (!isOwnerTech && me.role !== 'admin') return { ok: false, error: 'auth' };
  if (me.role !== 'admin') {
    const from = r.status;
    const okMove =
      (status === 'in_progress' && from === 'approved') ||
      (status === 'done' && from === 'in_progress');
    if (!okMove) return { ok: false, error: 'state' };
  }
  const now = new Date().toISOString();
  patch(id, (x) => ({
    ...x,
    status,
    updatedAt: now,
    events: [...x.events, { status, at: now, by: me.name }],
  }));
  return { ok: true };
}

export function cancelRequest(id: string, reason?: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  /* A technician can drop a job they already priced and the customer accepted,
     up to the point the work is marked done. */
  const isAssignedTech =
    me.role === 'technician' &&
    r.technicianId === me.id &&
    (r.status === 'approved' || r.status === 'in_progress');
  const allowed = me.role === 'admin' || r.customerId === me.id || isAssignedTech;
  if (!allowed) return { ok: false, error: 'auth' };
  if (r.status === 'done' || r.status === 'rated' || r.status === 'cancelled') return { ok: false, error: 'closed' };
  const why = (reason || '').trim().slice(0, 300);
  const now = new Date().toISOString();
  patch(id, (x) => ({
    ...x,
    status: 'cancelled',
    updatedAt: now,
    events: [
      ...x.events,
      {
        status: 'cancelled',
        at: now,
        by: me.name,
        kind: 'note',
        text: isAssignedTech ? 'tech_cancelled' : 'cancelled',
        note: why || undefined,
      },
    ],
  }));
  return { ok: true };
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

export function addJobPhoto(
  id: string,
  kind: 'before' | 'after',
  photoIds: string[]
): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  const isOwnerTech = me.role === 'technician' && r.technicianId === me.id;
  if (!isOwnerTech && me.role !== 'admin') return { ok: false, error: 'auth' };
  if (!photoIds.length) return { ok: false, error: 'empty' };
  const now = new Date().toISOString();
  patch(id, (x) => ({
    ...x,
    beforePhotos: kind === 'before' ? [...(x.beforePhotos || []), ...photoIds] : x.beforePhotos,
    afterPhotos: kind === 'after' ? [...(x.afterPhotos || []), ...photoIds] : x.afterPhotos,
    updatedAt: now,
    events: [
      ...x.events,
      { status: x.status, at: now, by: me.name, kind: 'note', text: kind === 'before' ? 'before_photo' : 'after_photo' },
    ],
  }));
  return { ok: true };
}

export function noteJob(id: string, text: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  const isOwnerTech = me.role === 'technician' && r.technicianId === me.id;
  if (!isOwnerTech && me.role !== 'admin') return { ok: false, error: 'auth' };
  const now = new Date().toISOString();
  patch(id, (x) => ({
    ...x,
    updatedAt: now,
    events: [...x.events, { status: x.status, at: now, by: me.name, kind: 'note', text }],
  }));
  return { ok: true };
}

/* Chat between the customer and the technician on a request. */
export function sendMessage(id: string, text: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  const isOwner = r.customerId === me.id;
  const isOwnerTech = me.role === 'technician' && r.technicianId === me.id;
  if (!isOwner && !isOwnerTech) return { ok: false, error: 'auth' };
  if (!r.technicianId) return { ok: false, error: 'notech' };
  const body = text.trim().slice(0, 1000);
  if (!body) return { ok: false, error: 'empty' };
  const now = new Date().toISOString();
  const first = !(r.msgs && r.msgs.length);
  patch(id, (x) => ({
    ...x,
    msgs: [...(x.msgs || []), { id: uid('m'), by: me.id, name: me.name, text: body, at: now }],
    updatedAt: now,
    events: first
      ? [...x.events, { status: x.status, at: now, by: me.name, kind: 'note', text: 'chat_started' }]
      : x.events,
  }));
  return { ok: true };
}

/* Signup documents for a technician: national ID photo and criminal record certificate. */
export function setUserDocs(id: string, docs: { idCard?: string; criminal?: string }): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me || me.id !== id) return { ok: false, error: 'auth' };
  const users = db.users.map((u) => (u.id === id ? { ...u, docs: { ...(u.docs || {}), ...docs } } : u));
  commit({ ...db, users });
  return { ok: true };
}

export function hasDocs(id: string): boolean {
  const u = userById(id);
  return !!u && !!u.docs && !!u.docs.idCard && !!u.docs.criminal;
}

/* Admin approves a technician; only verified technicians can quote on jobs. */
export function setVerified(id: string, verified: boolean): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me || me.role !== 'admin') return { ok: false, error: 'auth' };
  const users = db.users.map((u) => (u.id === id ? { ...u, verified, seen: true } : u));
  commit({ ...db, users });
  return { ok: true };
}

export function markReviewed(id: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me || me.role !== 'admin') return { ok: false, error: 'auth' };
  const users = db.users.map((u) => (u.id === id ? { ...u, seen: true } : u));
  commit({ ...db, users });
  return { ok: true };
}

export function isVerified(userId: string | null): boolean {
  const u = userById(userId);
  return !!u && (u.role !== 'technician' || !!u.verified);
}

/* Payment: cash on completion or online. Nothing is charged in the app. */
export function setPayMethod(id: string, pay: 'cash' | 'online'): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  if (r.customerId !== me.id && me.role !== 'admin') return { ok: false, error: 'auth' };
  if (r.status === 'cancelled') return { ok: false, error: 'closed' };
  patch(id, (x) => ({ ...x, pay, updatedAt: new Date().toISOString() }));
  return { ok: true };
}

/* Technician records that the money was collected (cash or an online transfer). */
export function markPaid(id: string, paid: boolean): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const r = requestById(id);
  if (!r) return { ok: false, error: 'missing' };
  const isOwnerTech = me.role === 'technician' && r.technicianId === me.id;
  if (!isOwnerTech && me.role !== 'admin') return { ok: false, error: 'auth' };
  const now = new Date().toISOString();
  patch(id, (x) => ({
    ...x,
    paid,
    updatedAt: now,
    events: [
      ...x.events,
      { status: x.status, at: now, by: me.name, kind: 'note', text: paid ? 'payment_collected' : 'payment_unset' },
    ],
  }));
  return { ok: true };
}

/* Customer favourites: technicians they have worked with. */
export function toggleFav(techId: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me || me.role !== 'customer') return { ok: false, error: 'auth' };
  const u = userById(techId);
  if (!u || u.role !== 'technician') return { ok: false, error: 'missing' };
  const has = (me.favs || []).indexOf(techId) >= 0;
  const favs = has ? (me.favs || []).filter((x) => x !== techId) : [...(me.favs || []), techId];
  const users = db.users.map((x) => (x.id === me.id ? { ...x, favs } : x));
  commit({ ...db, users });
  return { ok: true };
}

export function isFav(techId: string): boolean {
  const me = currentUser();
  return !!me && (me.favs || []).indexOf(techId) >= 0;
}

/* ---------- technicians, distance and notifications ---------- */

export function distanceKm(
  a?: { lat: number; lng: number },
  b?: { lat: number; lng: number }
): number | null {
  if (!a || !b) return null;
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}

export function completedJobs(userId: string): number {
  return db.requests.filter(
    (r) => r.technicianId === userId && (r.status === 'done' || r.status === 'rated')
  ).length;
}

/* Work photos a technician has on finished jobs (before/after ids). */
export function workPhotos(userId: string): string[] {
  const ids: string[] = [];
  for (const r of db.requests) {
    if (r.technicianId !== userId) continue;
    if (r.status !== 'done' && r.status !== 'rated') continue;
    ids.push(...(r.beforePhotos || []), ...(r.afterPhotos || []));
  }
  return ids.slice(0, 12);
}

export function technicians(): User[] {
  return db.users.filter((u) => u.role === 'technician' && u.active);
}

/* Things waiting on this user, newest first. Derived from the requests, never invented. */
export interface Notif {
  at: string;
  text: string;
  requestId: string;
  userId?: string;
  action: boolean;
}

export function notifications(userId: string): Notif[] {
  const me = userById(userId);
  if (!me) return [];
  const out: Notif[] = [];
  /* Admin: accounts and documents waiting on him. Cleared when he approves or suspends. */
  if (me.role === 'admin') {
    for (const u of db.users) {
      if (u.role === 'admin' || !u.active) continue;
      if (!u.seen) out.push({ at: u.createdAt, text: 'new_signup', requestId: '', userId: u.id, action: true });
      if (u.role === 'technician' && u.docs && (u.docs.idCard || u.docs.criminal) && !u.verified)
        out.push({ at: u.createdAt, text: 'docs_pending', requestId: '', userId: u.id, action: true });
    }
    return out.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 20);
  }
  for (const r of db.requests) {
    const isMine = r.customerId === userId;
    const isMyJob = r.technicianId === userId;
    if (!isMine && !isMyJob) continue;
    if (isMine) {
      if (r.status === 'quoted')
        out.push({ at: r.updatedAt, text: 'quote_waiting', requestId: r.id, action: true });
      if (r.status === 'done' && !r.customerRating)
        out.push({ at: r.updatedAt, text: 'rate_tech', requestId: r.id, action: true });
      if (r.msgs && r.msgs.length && r.msgs[r.msgs.length - 1].by !== userId && r.status !== 'cancelled')
        out.push({ at: r.msgs[r.msgs.length - 1].at, text: 'new_message', requestId: r.id, action: true });
    }
    if (isMyJob) {
      if (r.status === 'approved')
        out.push({ at: r.updatedAt, text: 'approved_start', requestId: r.id, action: true });
      if ((r.status === 'done' || r.status === 'rated') && !r.techRating)
        out.push({ at: r.updatedAt, text: 'rate_customer', requestId: r.id, action: true });
      if (r.msgs && r.msgs.length && r.msgs[r.msgs.length - 1].by !== userId && r.status !== 'cancelled')
        out.push({ at: r.msgs[r.msgs.length - 1].at, text: 'new_message', requestId: r.id, action: true });
    }
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 20);
}

export function setUserActive(id: string, active: boolean): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me || me.role !== 'admin') return { ok: false, error: 'auth' };
  const users = db.users.map((u) => (u.id === id ? { ...u, active, seen: true } : u));
  commit({ ...db, users });
  return { ok: true };
}

/* ---------- admin: create and remove accounts ---------- */

export function adminAddAdmin(input: {
  name: string;
  phone: string;
  password: string;
}): { ok: boolean; error?: string; phone?: string } {
  const me = currentUser();
  if (!me || me.role !== 'admin') return { ok: false, error: 'auth' };
  const name = input.name.trim();
  const phone = normalizePhone(input.phone);
  if (name.length < 2) return { ok: false, error: 'name' };
  if (!PHONE_RE.test(phone)) return { ok: false, error: 'phone' };
  if (input.password.length < 6) return { ok: false, error: 'password' };
  if (db.users.some((u) => u.phone === phone)) return { ok: false, error: 'exists' };
  const user: User = {
    id: uid(),
    role: 'admin',
    verified: true,
    name,
    phone,
    pass: hash(input.password),
    area: '',
    active: true,
    createdAt: new Date().toISOString(),
  };
  commit({ ...db, users: [...db.users, user] });
  return { ok: true, phone };
}

export function adminDeleteUser(id: string): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me || me.role !== 'admin') return { ok: false, error: 'auth' };
  if (id === me.id) return { ok: false, error: 'auth' };
  const target = db.users.find((u) => u.id === id);
  if (!target) return { ok: false, error: 'nouser' };
  if (target.role === 'admin') return { ok: false, error: 'auth' };
  commit({
    ...db,
    users: db.users.filter((u) => u.id !== id),
    requests: db.requests.filter((r) => r.customerId !== id && r.technicianId !== id),
  });
  return { ok: true };
}

/* ---------- account ---------- */

/* Categories a technician works in. No categories means he sees every open request. */
export function techCats(userId: string): string[] {
  const u = db.users.find((x) => x.id === userId);
  return (u && u.cats) || [];
}

export function requestMatchesTech(r: Req, userId: string): boolean {
  const cats = techCats(userId);
  if (!cats.length) return true;
  return cats.indexOf(r.category) >= 0;
}

export function updateProfile(input: {
  name: string;
  phone: string;
  area?: string;
  cats?: string[];
  geo?: { lat: number; lng: number };
}): { ok: boolean; error?: string } {
  const me = currentUser();
  if (!me) return { ok: false, error: 'auth' };
  const name = input.name.trim();
  const phone = normalizePhone(input.phone);
  if (name.length < 2) return { ok: false, error: 'name' };
  if (!PHONE_RE.test(phone)) return { ok: false, error: 'phone' };
  if (db.users.some((u) => u.id !== me.id && u.phone === phone)) return { ok: false, error: 'exists' };
  const area = (input.area === undefined ? me.area : input.area).trim();
  const cats = input.cats === undefined ? me.cats : input.cats.slice(0, 12);
  const geo = input.geo === undefined ? me.geo : input.geo;
  const users = db.users.map((u) => (u.id === me.id ? { ...u, name, phone, area, cats, geo } : u));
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
