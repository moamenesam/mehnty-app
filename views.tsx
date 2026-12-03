import { useState, useEffect, useSyncExternalStore, FormEvent, ChangeEvent } from 'react';
import * as S from './store';
import * as P from './photos';
import {
  t,
  getLang,
  subscribeLang,
  catLabel,
  urgLabel,
  statusLabel,
  roleLabel,
  CATEGORIES,
  URGENCIES,
} from './i18n';

export function useDB() {
  return useSyncExternalStore(S.subscribe, S.getDB);
}

export function useLang() {
  return useSyncExternalStore(subscribeLang, getLang);
}

/* ---------- shared bits ---------- */

export function StatusPill({ s }: { s: S.Status }) {
  return <span className={'pill ' + s}>{statusLabel(s)}</span>;
}

export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <div className="ico">+</div>
      <b>{title}</b>
      <p className="muted">{text}</p>
    </div>
  );
}

export function Timeline({ events }: { events: S.ReqEvent[] }) {
  const lang = useLang();
  return (
    <ul className="timeline">
      {events.map((e, i) => (
        <li key={i}>
          <b>{statusLabel(e.status)}</b>
          <span>
            {S.fmtDate(e.at, lang)} · {e.by}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ReqCard({ r, onOpen }: { r: S.Req; onOpen: () => void }) {
  const lang = useLang();
  return (
    <button className="req" onClick={onOpen}>
      <div className="top">
        <span className="cat">{catLabel(r.category)}</span>
        <StatusPill s={r.status} />
      </div>
      <p className="desc" dir="auto">{r.description}</p>
      <div className="meta">
        <span dir="auto">{r.address}</span>
        <span>{urgLabel(r.urgency)}</span>
      </div>
      <div className="foot">
        <span className="code">{r.code}</span>
        <span className="spacer" />
        <span>{S.fmtDate(r.createdAt, lang)}</span>
      </div>
    </button>
  );
}

/* ---------- customer ---------- */

export function CustomerPage({
  user,
  sub,
  navigate,
}: {
  user: S.User;
  sub: string[];
  navigate: (p: string) => void;
}) {
  useDB();
  const lang = useLang();

  if (sub[0] === 'new') return <NewRequest user={user} navigate={navigate} />;
  if (sub[0] === 'r' && sub[1]) {
    const r = S.requestById(sub[1]);
    if (r && r.customerId === user.id) return <RequestView r={r} user={user} navigate={navigate} />;
    return (
      <div className="wrap">
        <p className="muted">{t('Request not found.', 'الطلب مش موجود.')}</p>
        <button className="btn alt sm" onClick={() => navigate('/customer')}>
          {t('Back', 'رجوع')}
        </button>
      </div>
    );
  }

  const mine = S.getDB().requests.filter((r) => r.customerId === user.id);
  const active = mine.filter((r) => r.status !== 'done' && r.status !== 'cancelled');
  const past = mine.filter((r) => r.status === 'done' || r.status === 'cancelled');

  return (
    <div className="wrap">
      <div className="pagehead">
        <div className="grow">
          <h1 className="h1">{t('My requests', 'طلباتي')}</h1>
          <p className="muted">
            {t('Track every job you booked, from request to done.', 'تابع كل طلب من أول ما تطلبه لحد ما يخلص.')}
          </p>
        </div>
        <button className="btn coral" onClick={() => navigate('/customer/new')}>
          {t('Request a technician', 'اطلب فني')}
        </button>
      </div>

      <div className="section">
        <h2 className="h2">{t('Active', 'الشغال')}</h2>
        {active.length === 0 ? (
          <Empty
            title={t('No active requests', 'مفيش طلبات شغالة')}
            text={t('Book a technician and your request shows up here.', 'اطلب فني وطلبك هيظهر هنا.')}
          />
        ) : (
          <div className="list">
            {active.map((r) => (
              <ReqCard key={r.id} r={r} onOpen={() => navigate('/customer/r/' + r.id)} />
            ))}
          </div>
        )}
      </div>

      {past.length > 0 && (
        <div className="section">
          <h2 className="h2">{t('Finished', 'خلصوا')}</h2>
          <div className="list">
            {past.map((r) => (
              <ReqCard key={r.id} r={r} onOpen={() => navigate('/customer/r/' + r.id)} />
            ))}
          </div>
        </div>
      )}
      <p className="muted" style={{ marginTop: 22 }}>
        {t('Signed in as ', 'مسجل كـ ')}
        {user.name} · {S.fmtDate(user.createdAt, lang)}
      </p>
    </div>
  );
}

const MAX_PHOTOS = 4;

type Geo = { lat: number; lng: number; acc?: number };

function osmEmbed(g: { lat: number; lng: number }) {
  const d = 0.004;
  const bbox = [g.lng - d, g.lat - d, g.lng + d, g.lat + d].join(',');
  return (
    'https://www.openstreetmap.org/export/embed.html?bbox=' +
    encodeURIComponent(bbox) +
    '&layer=mapnik&marker=' +
    g.lat +
    ',' +
    g.lng
  );
}

function gmaps(g: { lat: number; lng: number }) {
  return 'https://www.google.com/maps/search/?api=1&query=' + g.lat + ',' + g.lng;
}

function coordsText(g: { lat: number; lng: number; acc?: number }) {
  return g.lat.toFixed(5) + ', ' + g.lng.toFixed(5) + (g.acc ? ' \u00b1' + Math.round(g.acc) + ' m' : '');
}

function NewRequest({ user, navigate }: { user: S.User; navigate: (p: string) => void }) {
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState(user.area || '');
  const [urgency, setUrgency] = useState('today');
  const [err, setErr] = useState('');

  const [photos, setPhotos] = useState<{ id: string; dataUrl: string; w: number; h: number; bytes: number }[]>([]);
  const [photoErr, setPhotoErr] = useState('');
  const [busy, setBusy] = useState(false);

  const [geo, setGeo] = useState<Geo | null>(null);
  const [geoErr, setGeoErr] = useState('');
  const [geoBusy, setGeoBusy] = useState(false);

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setPhotoErr('');
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) {
      setPhotoErr(t('You can attach up to 4 photos.', '\u0623\u0642\u0635\u0649 \u0639\u062f\u062f 4 \u0635\u0648\u0631.'));
      return;
    }
    const take = files.slice(0, room);
    if (files.length > room) setPhotoErr(t('You can attach up to 4 photos.', '\u0623\u0642\u0635\u0649 \u0639\u062f\u062f 4 \u0635\u0648\u0631.'));
    setBusy(true);
    const added: { id: string; dataUrl: string; w: number; h: number; bytes: number }[] = [];
    for (const f of take) {
      try {
        const c = await P.compressImage(f);
        added.push({ id: P.newPhotoId(), dataUrl: c.dataUrl, w: c.w, h: c.h, bytes: c.bytes });
      } catch (er) {
        setPhotoErr(t('One of the photos could not be read.', '\u0635\u0648\u0631\u0629 \u0645\u0646\u0647\u0645 \u0645\u0642\u062f\u0631\u062a\u0634 \u062a\u062a\u0642\u0631\u0623.'));
      }
    }
    setPhotos((prev) => [...prev, ...added]);
    setBusy(false);
  }

  function useLocation() {
    setGeoErr('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoErr(t('This browser has no location service.', '\u0627\u0644\u0645\u062a\u0635\u0641\u062d \u062f\u0647 \u0645\u0641\u064a\u0647\u0648\u0634 \u062e\u062f\u0645\u0629 \u0645\u0648\u0642\u0639.'));
      return;
    }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoBusy(false);
        setGeo({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          acc: Math.round(pos.coords.accuracy),
        });
      },
      (e) => {
        setGeoBusy(false);
        setGeoErr(
          e && e.code === 1
            ? t(
                'Location permission was denied. You can still send the request with the address you typed.',
                '\u0627\u0644\u0645\u0648\u0642\u0639 \u0645\u0631\u0641\u0648\u0636. \u062a\u0642\u062f\u0631 \u062a\u0628\u0639\u062a \u0627\u0644\u0637\u0644\u0628 \u0628\u0627\u0644\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0644\u064a \u0643\u062a\u0628\u062a\u0647.'
              )
            : t(
                'Could not get your location. You can still send the request with the address you typed.',
                '\u0645\u0642\u062f\u0631\u062a\u0634 \u0623\u062c\u064a\u0628 \u0645\u0648\u0642\u0639\u0643. \u062a\u0642\u062f\u0631 \u062a\u0628\u0639\u062a \u0627\u0644\u0637\u0644\u0628 \u0628\u0627\u0644\u0639\u0646\u0648\u0627\u0646.'
              )
        );
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const res = S.createRequest({ category, description, address, urgency, geo: geo || undefined, photos: [] });
    if (!res.ok) {
      setErr(res.error || 'error');
      return;
    }
    const id = res.id as string;
    if (photos.length) {
      const ids: string[] = [];
      for (const p of photos) {
        try {
          await P.savePhoto({
            id: p.id,
            requestId: id,
            dataUrl: p.dataUrl,
            w: p.w,
            h: p.h,
            bytes: p.bytes,
            createdAt: new Date().toISOString(),
          });
          ids.push(p.id);
        } catch (er) {
          setPhotoErr(t('Some photos could not be saved on this device.', '\u0628\u0639\u0636 \u0627\u0644\u0635\u0648\u0631 \u0645\u0642\u062f\u0631\u062a\u0634 \u062a\u062a\u062d\u0641\u0638 \u0639\u0644\u0649 \u0627\u0644\u062c\u0647\u0627\u0632.'));
        }
      }
      if (ids.length) S.setRequestPhotos(id, ids);
    }
    navigate('/customer/r/' + id);
  }

  const msg =
    err === 'category'
      ? t('Pick a category.', 'اختار نوع الخدمة.')
      : err === 'description'
      ? t('Describe the problem in a few words.', 'اوصف المشكلة بكلمتين.')
      : err === 'address'
      ? t('Add the address.', 'اكتب العنوان.')
      : '';

  return (
    <div className="wrap">
      <div className="pagehead">
        <div className="grow">
          <h1 className="h1">{t('New request', 'طلب جديد')}</h1>
          <p className="muted">
            {t('Tell us what needs fixing and where.', 'قولنا إيه اللي محتاج يتصلح وفين.')}
          </p>
        </div>
      </div>

      <form className="card pad" onSubmit={submit} noValidate>
        {msg && <div className="alert err">{msg}</div>}

        <div className="field">
          <label className="lab">{t('Service', 'الخدمة')}</label>
          <div className="chips">
            {CATEGORIES.map((c) => (
              <button
                type="button"
                key={c.key}
                className={'chip' + (category === c.key ? ' on' : '')}
                onClick={() => setCategory(c.key)}
              >
                {lang2(c)}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label className="lab" htmlFor="desc">
            {t('What is the problem?', 'المشكلة إيه؟')}
          </label>
          <textarea
            id="desc"
            className="inp"
            value={description}
            placeholder={t('Kitchen tap is leaking under the sink.', 'الحنفية في المطبخ بتنقط تحت الحوض.')}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="lab" htmlFor="addr">
            {t('Address', 'العنوان')}
          </label>
          <input
            id="addr"
            className="inp"
            value={address}
            placeholder={t('Area, street, building', 'المنطقة، الشارع، العمارة')}
            onChange={(e) => setAddress(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="lab">{t('When?', 'امتى؟')}</label>
          <div className="chips">
            {URGENCIES.map((u) => (
              <button
                type="button"
                key={u.key}
                className={'chip' + (urgency === u.key ? ' on' : '')}
                onClick={() => setUrgency(u.key)}
              >
                {getLang() === 'ar' ? u.ar : u.en}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label className="lab">{t('Photos (optional)', 'صور (اختياري)')}</label>
          {photoErr && <div className="alert err">{photoErr}</div>}
          {photos.length > 0 && (
            <div className="thumbs">
              {photos.map((p) => (
                <div className="thumb" key={p.id}>
                  <img src={p.dataUrl} alt="" />
                  <button
                    type="button"
                    className="thumbx"
                    aria-label={t('Remove photo', 'شيل الصورة')}
                    onClick={() => setPhotos((prev) => prev.filter((x) => x.id !== p.id))}
                  >
                    x
                  </button>
                </div>
              ))}
            </div>
          )}
          {photos.length < MAX_PHOTOS && (
            <label className={'btn ghost sm filebtn' + (busy ? ' busy' : '')}>
              {busy ? t('Preparing photos...', 'بجهز الصور...') : t('Add photos', 'ضيف صور')}
              <input type="file" accept="image/*" multiple onChange={onPick} disabled={busy} />
            </label>
          )}
          <p className="muted" style={{ marginTop: 8 }}>
            {t('Up to 4 photos, taken with the camera or picked from the gallery.', 'أقصى 4 صور، من الكاميرا أو من المعرض.')}
          </p>
        </div>

        <div className="field">
          <label className="lab">{t('Location (optional)', 'الموقع (اختياري)')}</label>
          {geo ? (
            <div>
              <p className="muted" dir="ltr">
                {coordsText(geo)}
              </p>
              <iframe className="mapmini" title="map" src={osmEmbed(geo)} loading="lazy" />
              <div className="btnrow" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => {
                    setGeo(null);
                    setGeoErr('');
                  }}
                >
                  {t('Remove location', 'شيل الموقع')}
                </button>
              </div>
            </div>
          ) : (
            <div>
              <button type="button" className="btn ghost sm" onClick={useLocation} disabled={geoBusy}>
                {geoBusy ? t('Getting your location...', 'بجيب موقعك...') : t('Use my location', 'استخدم موقعي')}
              </button>
              {geoErr && (
                <p className="muted" style={{ marginTop: 8 }}>
                  {geoErr}
                </p>
              )}
              <p className="muted" style={{ marginTop: 8 }}>
                {t(
                  'Optional. The address you typed is enough if location is off.',
                  'اختياري. العنوان اللي كتبته كفاية لو الموقع مقفول.'
                )}
              </p>
            </div>
          )}
        </div>

        <div className="btnrow" style={{ marginTop: 20 }}>
          <button className="btn ghost" type="button" onClick={() => navigate('/customer')}>
            {t('Cancel', 'إلغاء')}
          </button>
          <button className="btn" type="submit" disabled={busy}>
            {t('Send request', 'أرسل الطلب')}
          </button>
        </div>
      </form>
    </div>
  );
}

function lang2(c: { en: string; ar: string }) {
  return getLang() === 'ar' ? c.ar : c.en;
}

/* ---------- request detail (all roles) ---------- */

export function RequestView({
  r,
  user,
  navigate,
}: {
  r: S.Req;
  user: S.User;
  navigate: (p: string) => void;
}) {
  useDB();
  const lang = useLang();
  const [msg, setMsg] = useState('');
  const [imgs, setImgs] = useState<P.Photo[]>([]);
  const [zoom, setZoom] = useState<P.Photo | null>(null);
  const photoKey = (r.photos || []).join(',');
  useEffect(() => {
    let alive = true;
    const ids = r.photos || [];
    if (ids.length) {
      P.getPhotos(ids).then((list) => {
        if (alive) setImgs(list);
      });
    } else {
      setImgs([]);
    }
    return () => {
      alive = false;
    };
  }, [r.id, photoKey]);
  const tech = S.userById(r.technicianId);
  const customer = S.userById(r.customerId);

  const isTech = user.role === 'technician';
  const isAdmin = user.role === 'admin';
  const isOwner = user.role === 'customer' && r.customerId === user.id;
  const mineTech = isTech && r.technicianId === user.id;

  function act(fn: () => { ok: boolean; error?: string }, back: string) {
    const res = fn();
    if (!res.ok) setMsg(t('That action is not allowed now.', 'الإجراء ده مش متاح دلوقتي.'));
    else if (back) navigate(back);
  }

  return (
    <div className="wrap">
      <button className="iconbtn" onClick={() => navigate(isTech ? '/technician' : isAdmin ? '/admin' : '/customer')}>
        {t('Back', 'رجوع')}
      </button>

      <div className="pagehead" style={{ marginTop: 14 }}>
        <div className="grow">
          <p className="muted" style={{ marginBottom: 4 }}>
            <span className="code">{r.code}</span> · {S.fmtDate(r.createdAt, lang)}
          </p>
          <h1 className="h1">{catLabel(r.category)}</h1>
        </div>
        <StatusPill s={r.status} />
      </div>

      {msg && <div className="alert err">{msg}</div>}

      <div className="card pad">
        <dl className="kv">
          <div>
            <dt>{t('Problem', 'المشكلة')}</dt>
            <dd dir="auto">{r.description}</dd>
          </div>
          <div>
            <dt>{t('Address', 'العنوان')}</dt>
            <dd dir="auto">{r.address}</dd>
          </div>
          <div>
            <dt>{t('When', 'الوقت')}</dt>
            <dd>{urgLabel(r.urgency)}</dd>
          </div>
          <div>
            <dt>{t('Customer', 'العميل')}</dt>
            <dd>
              {customer ? customer.name : '-'}
              {customer ? ' · ' + customer.phone : ''}
            </dd>
          </div>
          <div>
            <dt>{t('Technician', 'الفني')}</dt>
            <dd>
              {tech ? tech.name : t('Not assigned yet', 'لسه متعينش')}
              {tech ? ' · ' + tech.phone : ''}
            </dd>
          </div>
        </dl>
      </div>

      {imgs.length > 0 && (
        <div className="card pad" style={{ marginTop: 14 }}>
          <h2 className="h2" style={{ marginTop: 0 }}>
            {t('Photos', 'الصور')}
          </h2>
          <div className="thumbs">
            {imgs.map((p) => (
              <button type="button" className="thumb" key={p.id} onClick={() => setZoom(p)}>
                <img src={p.dataUrl} alt="" />
              </button>
            ))}
          </div>
        </div>
      )}

      {r.geo && (
        <div className="card pad" style={{ marginTop: 14 }}>
          <h2 className="h2" style={{ marginTop: 0 }}>
            {t('Location', 'الموقع')}
          </h2>
          <p className="muted" dir="ltr">
            {coordsText(r.geo)}
          </p>
          <iframe className="mapmini" title="map" src={osmEmbed(r.geo)} loading="lazy" />
          <div className="btnrow" style={{ marginTop: 10 }}>
            <a className="btn ghost sm" href={gmaps(r.geo)} target="_blank" rel="noopener noreferrer">
              {t('Open in maps', 'افتح في الخرائط')}
            </a>
          </div>
        </div>
      )}

      {zoom && (
        <div className="lightbox" onClick={() => setZoom(null)}>
          <img src={zoom.dataUrl} alt="" />
          <button
            type="button"
            className="iconbtn lightclose"
            onClick={() => setZoom(null)}
            aria-label={t('Close', 'قفل')}
          >
            {t('Close', 'قفل')}
          </button>
        </div>
      )}

      <div className="btnrow" style={{ marginTop: 14 }}>
        {isTech && r.status === 'open' && (
          <button className="btn" onClick={() => act(() => S.acceptRequest(r.id), '/technician/r/' + r.id)}>
            {t('Accept job', 'اقبل الطلب')}
          </button>
        )}
        {mineTech && r.status === 'accepted' && (
          <button className="btn coral" onClick={() => act(() => S.updateStatus(r.id, 'in_progress'), '')}>
            {t('Start job', 'ابدأ الشغل')}
          </button>
        )}
        {mineTech && r.status === 'in_progress' && (
          <button className="btn" onClick={() => act(() => S.updateStatus(r.id, 'done'), '')}>
            {t('Mark as done', 'خلصت الشغل')}
          </button>
        )}
        {(isOwner || isAdmin) && (r.status === 'open' || r.status === 'accepted' || r.status === 'in_progress') && (
          <button
            className="btn ghost"
            onClick={() => act(() => S.cancelRequest(r.id), isAdmin ? '/admin' : '/customer')}
          >
            {t('Cancel request', 'إلغاء الطلب')}
          </button>
        )}
      </div>

      <div className="section">
        <h2 className="h2">{t('History', 'السجل')}</h2>
        <div className="card">
          <Timeline events={r.events} />
        </div>
      </div>
    </div>
  );
}

/* ---------- technician ---------- */

export function TechnicianPage({
  user,
  sub,
  navigate,
}: {
  user: S.User;
  sub: string[];
  navigate: (p: string) => void;
}) {
  const db = useDB();
  const lang = useLang();

  if (sub[0] === 'r' && sub[1]) {
    const r = S.requestById(sub[1]);
    if (r && (r.status === 'open' || r.technicianId === user.id)) {
      return <RequestView r={r} user={user} navigate={navigate} />;
    }
    return (
      <div className="wrap">
        <p className="muted">{t('Request not found.', 'الطلب مش موجود.')}</p>
        <button className="btn alt sm" onClick={() => navigate('/technician')}>
          {t('Back', 'رجوع')}
        </button>
      </div>
    );
  }

  const open = db.requests.filter((r) => r.status === 'open');
  const mine = db.requests.filter((r) => r.technicianId === user.id);
  const active = mine.filter((r) => r.status === 'accepted' || r.status === 'in_progress');
  const done = mine.filter((r) => r.status === 'done');

  return (
    <div className="wrap">
      <div className="pagehead">
        <div className="grow">
          <h1 className="h1">{t('Requests near you', 'طلبات قريبة منك')}</h1>
          <p className="muted">
            {user.area ? user.area + ' · ' : ''}
            {t('Accept a job and move it to done.', 'اقبل الطلب ووصّله لحد ما يخلص.')}
          </p>
        </div>
      </div>

      <div className="section">
        <h2 className="h2">{t('Open requests', 'طلبات مفتوحة')}</h2>
        {open.length === 0 ? (
          <Empty
            title={t('Nothing open right now', 'مفيش طلبات مفتوحة دلوقتي')}
            text={t('New customer requests appear here as soon as they are sent.', 'طلبات العملاء الجديدة بتظهر هنا أول ما تتبعت.')}
          />
        ) : (
          <div className="list">
            {open.map((r) => (
              <ReqCard key={r.id} r={r} onOpen={() => navigate('/technician/r/' + r.id)} />
            ))}
          </div>
        )}
      </div>

      <div className="section">
        <h2 className="h2">{t('My jobs', 'شغلي')}</h2>
        {active.length === 0 ? (
          <Empty title={t('No jobs in hand', 'مفيش شغل معاك')} text={t('Jobs you accept show up here.', 'الطلبات اللي بتقبلها بتظهر هنا.')} />
        ) : (
          <div className="list">
            {active.map((r) => (
              <ReqCard key={r.id} r={r} onOpen={() => navigate('/technician/r/' + r.id)} />
            ))}
          </div>
        )}
      </div>

      {done.length > 0 && (
        <div className="section">
          <h2 className="h2">{t('Completed', 'خلصت')}</h2>
          <div className="list">
            {done.map((r) => (
              <ReqCard key={r.id} r={r} onOpen={() => navigate('/technician/r/' + r.id)} />
            ))}
          </div>
        </div>
      )}
      <p className="muted" style={{ marginTop: 22 }}>
        {t('Signed in as ', 'مسجل كـ ')}
        {user.name} · {S.fmtDate(user.createdAt, lang)}
      </p>
    </div>
  );
}

/* ---------- admin ---------- */

const FILTERS: (S.Status | 'all')[] = ['all', 'open', 'accepted', 'in_progress', 'done', 'cancelled'];

export function AdminPage({
  user,
  sub,
  navigate,
}: {
  user: S.User;
  sub: string[];
  navigate: (p: string) => void;
}) {
  const db = useDB();
  const lang = useLang();
  const [filter, setFilter] = useState<S.Status | 'all'>('all');
  const [msg, setMsg] = useState('');
  if (sub[0] === 'r' && sub[1]) {
    const r = S.requestById(sub[1]);
    if (r) return <RequestView r={r} user={user} navigate={navigate} />;
  }
  const tab = sub[0] === 'users' ? 'users' : 'requests';

  const reqs = filter === 'all' ? db.requests : db.requests.filter((r) => r.status === filter);
  const counts = {
    users: db.users.length,
    open: db.requests.filter((r) => r.status === 'open').length,
    active: db.requests.filter((r) => r.status === 'accepted' || r.status === 'in_progress').length,
    done: db.requests.filter((r) => r.status === 'done').length,
  };

  return (
    <div className="wrap wide">
      <div className="pagehead">
        <div className="grow">
          <h1 className="h1">{t('Platform admin', 'إدارة المنصة')}</h1>
          <p className="muted">
            {t('Every user and every request on Mehnty.', 'كل المستخدمين وكل الطلبات على مهنتي.')}
          </p>
        </div>
        <div className="btnrow">
          <span className="chip sm">{counts.users} {t('users', 'مستخدم')}</span>
          <span className="chip sm">{counts.open} {t('open', 'مفتوح')}</span>
          <span className="chip sm">{counts.active} {t('active', 'شغال')}</span>
          <span className="chip sm">{counts.done} {t('done', 'منتهي')}</span>
        </div>
      </div>

      <div className="tabs">
        <button className={'tab' + (tab === 'requests' ? ' on' : '')} onClick={() => navigate('/admin')}>
          {t('Requests', 'الطلبات')}
        </button>
        <button className={'tab' + (tab === 'users' ? ' on' : '')} onClick={() => navigate('/admin/users')}>
          {t('Users', 'المستخدمين')}
        </button>
      </div>

      {msg && <div className="alert err">{msg}</div>}

      {tab === 'requests' ? (
        <>
          <div className="chips" style={{ marginBottom: 12 }}>
            {FILTERS.map((f) => (
              <button key={f} className={'chip' + (filter === f ? ' on' : '')} onClick={() => setFilter(f)}>
                {f === 'all' ? t('All', 'الكل') : statusLabel(f as S.Status)}
              </button>
            ))}
          </div>

          {reqs.length === 0 ? (
            <Empty title={t('No requests here', 'مفيش طلبات هنا')} text={t('Nothing matches this filter yet.', 'مفيش حاجة مطابقة للفلتر ده.')} />
          ) : (
            <div className="tbl">
              <div className="tr head">
                <span>{t('Code', 'الكود')}</span>
                <span>{t('Customer', 'العميل')}</span>
                <span>{t('Service', 'الخدمة')}</span>
                <span>{t('Status', 'الحالة')}</span>
                <span />
              </div>
              {reqs.map((r) => {
                const c = S.userById(r.customerId);
                const tech = S.userById(r.technicianId);
                return (
                  <div className="tr" key={r.id}>
                    <span className="code">{r.code}</span>
                    <span className="who">
                      <b>{c ? c.name : '-'}</b>
                    </span>
                    <span className="col2">
                      {catLabel(r.category)}
                      <span className="muted" style={{ display: 'block' }}>
                        {tech ? t('Tech: ', 'الفني: ') + tech.name : t('Unassigned', 'غير معين')}
                      </span>
                    </span>
                    <span>
                      <StatusPill s={r.status} />
                    </span>
                    <span className="acts">
                      <button className="linkbtn" onClick={() => navigate('/admin/r/' + r.id)}>
                        {t('Open', 'فتح')}
                      </button>
                      {(r.status === 'open' || r.status === 'accepted' || r.status === 'in_progress') && (
                        <button
                          className="linkbtn danger"
                          onClick={() => {
                            const res = S.cancelRequest(r.id);
                            if (!res.ok) setMsg(t('Could not cancel this request.', 'مش قادر ألغي الطلب ده.'));
                          }}
                        >
                          {t('Cancel', 'إلغاء')}
                        </button>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="tbl">
          <div className="tr head">
            <span>{t('Role', 'الدور')}</span>
            <span>{t('Name', 'الاسم')}</span>
            <span>{t('Phone', 'الموبايل')}</span>
            <span>{t('State', 'الحالة')}</span>
            <span />
          </div>
          {db.users.map((u) => (
            <div className="tr" key={u.id}>
              <span className="chip sm">{roleLabel(u.role)}</span>
              <span className="who">
                <span className="avatar">{u.name.slice(0, 1)}</span>
                <b>{u.name}</b>
              </span>
              <span className="col2">{u.phone}</span>
              <span>
                <span className={'pill ' + (u.active ? 'done' : 'cancelled')}>
                  {u.active ? t('Active', 'نشط') : t('Suspended', 'موقوف')}
                </span>
              </span>
              <span className="acts">
                {u.role !== 'admin' && (
                  <button
                    className={'linkbtn' + (u.active ? ' danger' : '')}
                    onClick={() => S.setUserActive(u.id, !u.active)}
                  >
                    {u.active ? t('Suspend', 'إيقاف') : t('Restore', 'تفعيل')}
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      <p className="muted" style={{ marginTop: 18 }}>
        {t('Signed in as ', 'مسجل كـ ')}
        {user.name} · {S.fmtDate(user.createdAt, lang)}
      </p>
    </div>
  );
}

/* ---------- account ---------- */

export function AccountPage({ user, navigate }: { user: S.User; navigate: (p: string) => void }) {
  useDB();
  const lang = useLang();

  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [area, setArea] = useState(user.area || '');
  const [pmsg, setPmsg] = useState('');
  const [perr, setPerr] = useState('');

  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [wmsg, setWmsg] = useState('');
  const [werr, setWerr] = useState('');

  const areaLabel = user.role === 'technician' ? t('Service area', 'منطقة الخدمة') : t('Address', 'العنوان');

  const ACCOUNT_ERR: Record<string, { en: string; ar: string }> = {
    name: { en: 'Enter your name.', ar: 'اكتب اسمك.' },
    phone: { en: 'Enter a valid Egyptian mobile number.', ar: 'اكتب رقم موبايل مصري صحيح.' },
    exists: { en: 'This number already has an account.', ar: 'الرقم ده عنده حساب بالفعل.' },
    wrongpass: { en: 'Current password is wrong.', ar: 'كلمة السر الحالية غلط.' },
    password: { en: 'New password needs at least 6 characters.', ar: 'كلمة السر الجديدة لازم 6 حروف على الأقل.' },
    samepass: { en: 'Pick a password different from the current one.', ar: 'اختار كلمة سر مختلفة عن الحالية.' },
    match: { en: 'The two passwords do not match.', ar: 'كلمتين السر مش زي بعض.' },
  };
  const msgFor = (key: string) => {
    const x = ACCOUNT_ERR[key];
    if (!x) return '';
    return getLang() === 'ar' ? x.ar : x.en;
  };

  function saveProfile(e: FormEvent) {
    e.preventDefault();
    setPmsg('');
    setPerr('');
    const res = S.updateProfile({ name, phone, area });
    if (!res.ok) {
      setPerr(res.error || 'name');
      return;
    }
    setName(name.trim());
    setPhone(S.normalizePhone(phone));
    setArea(area.trim());
    setPmsg(t('Saved.', 'تم الحفظ.'));
  }

  function savePassword(e: FormEvent) {
    e.preventDefault();
    setWmsg('');
    setWerr('');
    if (next !== again) {
      setWerr('match');
      return;
    }
    const res = S.changePassword(cur, next);
    if (!res.ok) {
      setWerr(res.error || 'password');
      return;
    }
    setCur('');
    setNext('');
    setAgain('');
    setWmsg(t('Password changed.', 'تم تغيير كلمة السر.'));
  }

  return (
    <div className="wrap">
      <button className="iconbtn" onClick={() => navigate('/' + user.role)}>
        {t('Back', 'رجوع')}
      </button>

      <div className="pagehead" style={{ marginTop: 14 }}>
        <div className="grow">
          <h1 className="h1">{t('My account', 'حسابي')}</h1>
          <p className="muted">{t('Your name, number and password.', 'اسمك ورقمك وكلمة السر.')}</p>
        </div>
        <span className="chip sm">{roleLabel(user.role)}</span>
      </div>

      <div className="card pad">
        <h2 className="h2" style={{ marginTop: 0 }}>
          {t('Profile', 'البيانات')}
        </h2>
        {pmsg && <div className="alert ok">{pmsg}</div>}
        {perr && <div className="alert err">{msgFor(perr)}</div>}
        <form onSubmit={saveProfile} noValidate>
          <div className="field">
            <label className="lab" htmlFor="acc-name">
              {t('Full name', 'الاسم بالكامل')}
            </label>
            <input id="acc-name" className="inp" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label className="lab" htmlFor="acc-phone">
              {t('Mobile number', 'رقم الموبايل')}
            </label>
            <input
              id="acc-phone"
              className="inp"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              dir="ltr"
            />
          </div>
          {user.role !== 'admin' && (
            <div className="field">
              <label className="lab" htmlFor="acc-area">
                {areaLabel}
              </label>
              <input id="acc-area" className="inp" value={area} onChange={(e) => setArea(e.target.value)} dir="auto" />
            </div>
          )}
          <div className="btnrow" style={{ marginTop: 16 }}>
            <button className="btn" type="submit">
              {t('Save changes', 'حفظ التعديلات')}
            </button>
          </div>
        </form>
      </div>

      <div className="card pad" style={{ marginTop: 14 }}>
        <h2 className="h2" style={{ marginTop: 0 }}>
          {t('Password', 'كلمة السر')}
        </h2>
        {wmsg && <div className="alert ok">{wmsg}</div>}
        {werr && <div className="alert err">{msgFor(werr)}</div>}
        <form onSubmit={savePassword} noValidate>
          <div className="field">
            <label className="lab" htmlFor="acc-cur">
              {t('Current password', 'كلمة السر الحالية')}
            </label>
            <input id="acc-cur" className="inp" type="password" value={cur} onChange={(e) => setCur(e.target.value)} />
          </div>
          <div className="field">
            <label className="lab" htmlFor="acc-new">
              {t('New password', 'كلمة السر الجديدة')}
            </label>
            <input
              id="acc-new"
              className="inp"
              type="password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              placeholder={t('At least 6 characters', '6 حروف على الأقل')}
            />
          </div>
          <div className="field">
            <label className="lab" htmlFor="acc-again">
              {t('New password again', 'كلمة السر الجديدة تاني')}
            </label>
            <input id="acc-again" className="inp" type="password" value={again} onChange={(e) => setAgain(e.target.value)} />
          </div>
          <div className="btnrow" style={{ marginTop: 16 }}>
            <button className="btn alt" type="submit">
              {t('Change password', 'تغيير كلمة السر')}
            </button>
          </div>
        </form>
      </div>

      <p className="muted" style={{ marginTop: 18 }}>
        {t('Signed in as ', 'مسجل كـ ')}
        {user.name} · {S.fmtDate(user.createdAt, lang)}
      </p>
    </div>
  );
}
