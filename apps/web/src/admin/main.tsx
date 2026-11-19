import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AccountDetail } from './AccountDetail';
import { Accounts } from './Accounts';
import { api, closeAdminSocket, post } from './api';
import { Login } from './Login';
import './styles.css';

function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}

function App() {
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  const hash = useHash();

  useEffect(() => {
    api<{ email: string }>('/api/me')
      .then((u) => setEmail(u.email))
      .catch(() => setEmail(null));
  }, []);

  if (email === undefined) return <div className="center muted">Yükleniyor…</div>;
  if (!email) return <Login onLogin={setEmail} />;

  const accountId = hash.match(/^#\/a\/([\w-]+)/)?.[1];
  const logout = async () => {
    await post('/api/auth/logout').catch(() => {});
    closeAdminSocket();
    setEmail(null);
  };

  return (
    <div className="app">
      <header className="topbar">
        <a href="#/" className="brand">
          ⚽ Canlı Oyunlar
        </a>
        <span className="muted">{email}</span>
        <button className="ghost" onClick={logout}>
          Çıkış
        </button>
      </header>
      <main>{accountId ? <AccountDetail key={accountId} id={accountId} /> : <Accounts />}</main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
