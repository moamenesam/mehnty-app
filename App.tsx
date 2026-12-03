import { useEffect, useState, FormEvent } from 'react';
import * as S from './store';
import { t, getLang, setLang, initLang } from './i18n';
import {
  useDB,
  useLang,
  CustomerPage,
  TechnicianPage,
  AdminPage,
  AccountPage,
  TechProfilePage,
  NotificationsPage,
} from './views';

const BASE = ((import.meta as any).env?.BASE_URL || '/').replace(/\/$/, '');

export function navigate(to: string) {
  const url = BASE + to;
  if (url !== location.pathname + location.search) history.pushState({}, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}

function usePath() {
  const [p, setP] = useState(location.pathname);
  useEffect(() => {
    const on = () => setP(location.pathname);
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  return p;
}

function routeOf(p: string) {
  let path = p;
  if (BASE && path.startsWith(BASE)) path = path.slice(BASE.length);
  if (!path.startsWith('/')) path = '/' + path;
  return path;
}

/* ---------- language button ---------- */

function LangButton() {
  const lang = useLang();
  return (
    <button
      className={'langbtn' + (lang === 'ar' ? ' on' : '')}
      onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
      aria-label="Language"
    >
      {lang === 'ar' ? 'عربي' : 'EN'}
    </button>
  );
}

/* ---------- auth ---------- */

const ERR: Record<string, { en: string; ar: string }> = {
  nouser: { en: 'No account with this number.', ar: 'مفيش حساب بالرقم ده.' },
  wrongpass: { en: 'Wrong password.', ar: 'كلمة السر غلط.' },
  suspended: { en: 'This account is suspended.', ar: 'الحساب ده موقوف.' },
  exists: { en: 'This number already has an account.', ar: 'الرقم ده عنده حساب بالفعل.' },
  phone: { en: 'Enter a valid Egyptian mobile number.', ar: 'اكتب رقم موبايل مصري صحيح.' },
  password: { en: 'Password needs at least 6 characters.', ar: 'كلمة السر لازم 6 حروف على الأقل.' },
  name: { en: 'Enter your name.', ar: 'اكتب اسمك.' },
};

function Auth() {
  useLang();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [role, setRole] = useState<'customer' | 'technician'>('customer');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    if (mode === 'in') {
      const res = S.signIn(phone, pass);
      if (!res.ok) {
        setErr(res.error || 'wrongpass');
        return;
      }
    } else {
      const res = S.signUp({ role, name, phone, password: pass, area });
      if (!res.ok) {
        setErr(res.error || 'name');
        return;
      }
    }
    const u = S.currentUser();
    navigate(u ? '/' + u.role : '/');
  }

  const errText = err && ERR[err] ? (getLang() === 'ar' ? ERR[err].ar : ERR[err].en) : '';

  return (
    <div className="auth">
      <div className="authcard">
        <div className="mark">M</div>
        <h1>{mode === 'in' ? t('Welcome back', 'أهلاً بيك تاني') : t('Create your account', 'اعمل حسابك')}</h1>
        <p className="sub">
          {mode === 'in'
            ? t('Sign in to manage your requests.', 'سجّل الدخول لإدارة طلباتك.')
            : t('One account for customers and technicians.', 'حساب واحد للعملاء والفنيين.')}
        </p>

        <div className="tabs">
          <button className={'tab' + (mode === 'in' ? ' on' : '')} onClick={() => { setMode('in'); setErr(''); }}>
            {t('Sign in', 'تسجيل الدخول')}
          </button>
          <button className={'tab' + (mode === 'up' ? ' on' : '')} onClick={() => { setMode('up'); setErr(''); }}>
            {t('Create account', 'إنشاء حساب')}
          </button>
        </div>

        {errText && <div className="alert err">{errText}</div>}

        <form onSubmit={submit} noValidate>
          {mode === 'up' && (
            <>
              <div className="field">
                <label className="lab">{t('I am a', 'أنا')}</label>
                <div className="chips">
                  <button
                    type="button"
                    className={'chip' + (role === 'customer' ? ' on' : '')}
                    onClick={() => setRole('customer')}
                  >
                    {t('Customer', 'عميل')}
                  </button>
                  <button
                    type="button"
                    className={'chip' + (role === 'technician' ? ' on' : '')}
                    onClick={() => setRole('technician')}
                  >
                    {t('Technician', 'فني')}
                  </button>
                </div>
              </div>

              <div className="field">
                <label className="lab" htmlFor="name">
                  {t('Full name', 'الاسم بالكامل')}
                </label>
                <input id="name" className="inp" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Your name', 'اسمك')} />
              </div>
            </>
          )}

          <div className="field">
            <label className="lab" htmlFor="phone">
              {t('Mobile number', 'رقم الموبايل')}
            </label>
            <input
              id="phone"
              className="inp"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01X XXXX XXXX"
              inputMode="tel"
              dir="ltr"
            />
          </div>

          {mode === 'up' && role === 'technician' && (
            <div className="field">
              <label className="lab" htmlFor="area">
                {t('Service area', 'منطقة الخدمة')}
              </label>
              <input id="area" className="inp" value={area} onChange={(e) => setArea(e.target.value)} placeholder={t('Area you work in', 'المنطقة اللي بتشتغل فيها')} />
            </div>
          )}

          <div className="field">
            <label className="lab" htmlFor="pass">
              {t('Password', 'كلمة السر')}
            </label>
            <input
              id="pass"
              className="inp"
              type="password"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              placeholder={t('At least 6 characters', '6 حروف على الأقل')}
            />
          </div>

          <button className="btn block" type="submit">
            {mode === 'in' ? t('Sign in', 'تسجيل الدخول') : t('Create account', 'إنشاء حساب')}
          </button>
        </form>

        <div className="demo">
          {t('Demo admin account: ', 'حساب الأدمن التجريبي: ')}
          <code>01000000000</code> · <code>admin1234</code>
        </div>
        <div style={{ marginTop: 12, textAlign: 'center' }}>
          <LangButton />
        </div>
      </div>
    </div>
  );
}

/* ---------- shell ---------- */

export default function App() {
  useDB();
  useLang();
  const raw = usePath();
  const path = routeOf(raw);
  const user = S.currentUser();
  const sub = path.split('/').filter(Boolean);

  useEffect(() => {
    initLang();
  }, []);

  if (!user) return <Auth />;

  const home = '/' + user.role;
  let section = sub[0] || user.role;

  const openSections = ['account', 'tech', 'notifications', user.role];
  if (openSections.indexOf(section) < 0) {
    section = user.role;
    sub.length = 0;
    sub.push(user.role);
  }
  if (user.role === 'admin' && section === 'admin' && sub.length === 0) sub.push('admin');

  let view = null;
  if (section === 'tech' && sub[1]) {
    view = <TechProfilePage id={sub[1]} user={user} navigate={navigate} />;
  } else if (section === 'notifications') {
    view = <NotificationsPage user={user} navigate={navigate} />;
  } else if (section === 'account') {
    view = <AccountPage user={user} navigate={navigate} />;
  } else if (section === 'customer' && user.role === 'customer') {
    view = <CustomerPage user={user} sub={sub.slice(1)} navigate={navigate} />;
  } else if (section === 'technician' && user.role === 'technician') {
    view = <TechnicianPage user={user} sub={sub.slice(1)} navigate={navigate} />;
  } else if (section === 'admin' && user.role === 'admin') {
    view = <AdminPage user={user} sub={sub.slice(1)} navigate={navigate} />;
  } else {
    view = <div className="wrap"><p className="muted">Not found.</p></div>;
  }

  const roleLabel = user.role === 'customer' ? t('Customer', 'عميل') : user.role === 'technician' ? t('Technician', 'فني') : t('Admin', 'الإدارة');

  return (
    <div className="app">
      <header className="topbar">
        <a
          className="brand"
          href={BASE + home}
          onClick={(e) => {
            e.preventDefault();
            navigate(home);
          }}
        >
          <span className="mark">M</span>
          <span className="btxt">
            <b>Mehnty</b>
            <span>{t('Home services', 'خدمات منزلية')}</span>
          </span>
        </a>
        <span className="spacer" />
        <button
          type="button"
          className={'userchip' + (section === 'account' ? ' on' : '')}
          onClick={() => navigate('/account')}
          title={t('My account', 'حسابي')}
        >
          <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
          <span className="who-txt">
            <b>{user.name}</b>
            <span>{roleLabel}</span>
          </span>
          <span className="chip-lab">{t('Account', 'حسابي')}</span>
        </button>
        <button
          type="button"
          className={'iconbtn' + (section === 'notifications' ? ' on' : '')}
          onClick={() => navigate('/notifications')}
          aria-label={t('Notifications', 'التنبيهات')}
          title={t('Notifications', 'التنبيهات')}
        >
          {t('Alerts', 'تنبيهات')}
          {S.notifications(user.id).filter((x) => x.action).length > 0
            ? ' (' + S.notifications(user.id).filter((x) => x.action).length + ')'
            : ''}
        </button>
        <LangButton />
        <button className="iconbtn" onClick={() => { S.signOut(); navigate('/'); }}>
          {t('Log out', 'خروج')}
        </button>
      </header>
      <main>{view}</main>
    </div>
  );
}
