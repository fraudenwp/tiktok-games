import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AccountStatus } from '@canli/core';
import { api, CONNECTION_LABEL, post, useGames, useStatuses, type Account } from './api';

export function StatusBadge({ account, status }: { account: Account; status?: AccountStatus }) {
  if (!account.isActive) return <span className="badge off">Pasif</span>;
  const c = status?.connection ?? (account.tiktokEnabled ? 'queued' : 'disabled');
  return <span className={`badge ${c}`}>{CONNECTION_LABEL[c] ?? c}</span>;
}

export function Accounts() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState('');
  const games = useGames();
  const statuses = useStatuses();
  const [form, setForm] = useState({ tiktokUsername: '', displayName: '', activeGameId: 'futbol' });

  const reload = useCallback(() => {
    api<Account[]>('/api/accounts').then(setAccounts).catch((e) => setError(e.message));
  }, []);
  useEffect(reload, [reload]);

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await post('/api/accounts', form);
      setForm({ ...form, tiktokUsername: '', displayName: '' });
    });
  };

  const gameName = (id: string) => games.find((g) => g.id === id)?.name ?? id;

  return (
    <div className="stack">
      <section className="card">
        <h2>Hesap ekle</h2>
        <form className="row" onSubmit={add}>
          <input placeholder="TikTok kullanıcı adı (@olmadan)" value={form.tiktokUsername} onChange={(e) => setForm({ ...form, tiktokUsername: e.target.value })} required />
          <input placeholder="Görünen ad (opsiyonel)" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
          <select value={form.activeGameId} onChange={(e) => setForm({ ...form, activeGameId: e.target.value })}>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <button>Ekle</button>
        </form>
        {error && <p className="error">{error}</p>}
      </section>

      <div className="grid">
        {accounts.map((a) => {
          const s = statuses[a.id];
          return (
            <article key={a.id} className={`card account ${a.isActive ? '' : 'inactive'}`}>
              <div className="row between">
                <a href={`#/a/${a.id}`} className="title">
                  {a.displayName || a.tiktokUsername}
                </a>
                <StatusBadge account={a} status={s} />
              </div>
              <div className="muted">@{a.tiktokUsername}</div>
              <div>🎮 {gameName(s?.gameId ?? a.activeGameId)}</div>
              {s && <div className="summary">{s.summary || '—'}</div>}
              {s && (
                <div className="muted small">
                  👁 {s.viewers} izleyici {s.crowd && <span className="badge crowd">Kalabalık modu</span>}
                </div>
              )}
              {s?.nextGame && !s.waiting && (
                <div className="muted small">
                  ⏭ Sıradaki: {gameName(s.nextGame.gameId)} · {Math.ceil(s.nextGame.inSec / 60)} dk
                </div>
              )}
              {s?.waiting && <div className="muted small">⏸ Yayın bekleniyor, oyun duraklatıldı (yayın açılınca kendiliğinden devam eder)</div>}
              {s?.error && <div className="error small">{s.error}</div>}
              <div className="row">
                <a className="button" href={`#/a/${a.id}`}>
                  Detay
                </a>
                {a.isActive ? (
                  <button className="ghost" onClick={() => run(() => post(`/api/accounts/${a.id}/deactivate`))}>
                    Pasif yap
                  </button>
                ) : (
                  <button onClick={() => run(() => post(`/api/accounts/${a.id}/activate`))}>Aktif et</button>
                )}
                <button
                  className="danger"
                  onClick={() => confirm(`@${a.tiktokUsername} silinsin mi? Lider tablosu ve maç geçmişi de silinir.`) && run(() => api(`/api/accounts/${a.id}`, { method: 'DELETE' }))}
                >
                  Sil
                </button>
              </div>
            </article>
          );
        })}
        {!accounts.length && <p className="muted">Henüz hesap yok. Yukarıdan ekleyin.</p>}
      </div>
    </div>
  );
}
