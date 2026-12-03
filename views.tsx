import { useState, useSyncExternalStore, FormEvent } from 'react';
import * as S from './store';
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

function NewRequest({ user, navigate }: { user: S.User; navigate: (p: string) => void }) {
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState(user.area || '');
  const [urgency, setUrgency] = useState('today');
  const [err, setErr] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const res = S.createRequest({ category, description, address, urgency });
    if (!res.ok) {
      setErr(res.error || 'error');
      return;
    }
    navigate('/customer/r/' + res.id);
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

        <div className="btnrow" style={{ marginTop: 20 }}>
          <button className="btn ghost" type="button" onClick={() => navigate('/customer')}>
            {t('Cancel', 'إلغاء')}
          </button>
          <button className="btn" type="submit">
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
  if (sub[0] === 'r' && sub[1]) {
    const r = S.requestById(sub[1]);
    if (r) return <RequestView r={r} user={user} navigate={navigate} />;
  }
  const tab = sub[0] === 'users' ? 'users' : 'requests';
  const [filter, setFilter] = useState<S.Status | 'all'>('all');
  const [msg, setMsg] = useState('');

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
