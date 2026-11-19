import { useCallback, useEffect, useState } from 'react';
import type { LeaderboardEntry } from '@canli/core';
import { StatusBadge } from './Accounts';
import { api, post, useEventLog, useGames, useStatuses, type Account, type GameInfo, type Rotation } from './api';
import { ConfigForm } from './ConfigForm';
import { Simulator } from './Simulator';

interface ConfigResponse {
  gameId: string;
  defaults: Record<string, unknown>;
  override: Record<string, unknown> | null;
  effective: Record<string, unknown>;
  error: string | null;
}

interface MatchRow {
  id: number;
  endedAt: string;
  result: Record<string, unknown>;
}

function matchSummary(r: Record<string, unknown>): string {
  const score = r.score as Record<string, number> | undefined;
  const names = r.teamNames as Record<string, string> | undefined;
  if (score && names) return `${names.red} ${score.red} - ${score.blue} ${names.blue}`;
  if (typeof r.caught === 'number') {
    const winner = r.winner as { user: { nickname: string }; score: number } | null;
    return `${r.round}. sefer · ${r.caught}/${r.thrown} simit kapıldı${winner ? ` · Kral: ${winner.user.nickname} (${winner.score})` : ''}`;
  }
  if (Array.isArray(r.ustalar)) {
    const usta = (r.ustalar as { nickname: string }[])[0];
    return `${r.round}. horon · ${r.joins} kişi · ${r.totalCoins} coin${usta ? ` · Usta: ${usta.nickname}` : ''}`;
  }
  if (typeof r.joins === 'number' && typeof r.totalCoins === 'number') {
    const head = r.head as { user: { nickname: string }; coins: number } | null;
    return `${r.round}. düğün · ${r.joins} kişi halayda · ${r.totalCoins} coin${head ? ` · Halaybaşı: ${head.user.nickname}` : ''}`;
  }
  if (typeof r.totalCoins === 'number') return `${r.totalCoins} coin`;
  return JSON.stringify(r).slice(0, 80);
}

/** Automatic game playlist: each game runs for N minutes, switching at the next round break. */
function RotationEditor(props: {
  account: Account;
  games: GameInfo[];
  next: { gameId: string; inSec: number } | null | undefined;
  onSaved: (a: Account) => void;
  onError: (m: string) => void;
}) {
  const { account, games, next } = props;
  const [rot, setRot] = useState<Rotation>(account.rotation);
  const [saved, setSaved] = useState('');
  useEffect(() => setRot(account.rotation), [account.id, JSON.stringify(account.rotation)]);
  const name = (gameId: string) => games.find((g) => g.id === gameId)?.name ?? gameId;
  const setItem = (i: number, patch: Partial<Rotation['items'][number]>) =>
    setRot({ ...rot, items: rot.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });

  const save = async () => {
    try {
      const a = await api<Account>(`/api/accounts/${account.id}/rotation`, { method: 'PUT', body: rot });
      props.onSaved(a);
      setSaved('Kaydedildi');
    } catch (e) {
      props.onError((e as Error).message);
    }
  };

  return (
    <section className="card">
      <h3>Otomatik oyun sırası</h3>
      <label className="row small">
        <input type="checkbox" checked={rot.enabled} onChange={(e) => setRot({ ...rot, enabled: e.target.checked })} /> Oyunlar sırayla kendiliğinden değişsin
      </label>
      {rot.items.map((it, i) => (
        <div className="row" key={i}>
          <span className="muted">{i + 1}.</span>
          <select value={it.gameId} onChange={(e) => setItem(i, { gameId: e.target.value })}>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <input type="number" min={3} max={240} value={it.minutes} onChange={(e) => setItem(i, { minutes: Number(e.target.value) })} style={{ width: 80 }} />
          <span className="muted small">dk</span>
          <button className="ghost" disabled={rot.items.length <= 1} onClick={() => setRot({ ...rot, items: rot.items.filter((_, j) => j !== i) })}>
            ✕
          </button>
        </div>
      ))}
      <div className="row">
        <button
          className="ghost"
          disabled={rot.items.length >= 10}
          onClick={() => setRot({ ...rot, items: [...rot.items, { gameId: games[0]?.id ?? 'futbol', minutes: 15 }] })}
        >
          + Oyun ekle
        </button>
        <button onClick={save}>Kaydet</button>
        {saved && <span className="muted small">{saved}</span>}
      </div>
      <p className="muted small">
        Süre dolunca oyun maç/sefer arasında değişir (en fazla 5 dk bekler). Yayın kapalıyken sıra ilerlemez.
        {next && rot.enabled && ` Sıradaki: ${name(next.gameId)} · ${Math.ceil(next.inSec / 60)} dk sonra.`}
      </p>
    </section>
  );
}

export function AccountDetail({ id }: { id: string }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [config, setConfig] = useState<ConfigResponse | null>(null);
  const [draft, setDraft] = useState<unknown>(null);
  const [metric, setMetric] = useState('');
  const [scope, setScope] = useState<'daily' | 'all_time'>('daily');
  const [board, setBoard] = useState<LeaderboardEntry[]>([]);
  const [matches, setMatches] = useState<MatchRow[]>([]);
  const [preview, setPreview] = useState(true);
  const games = useGames();
  const status = useStatuses()[id];
  const events = useEventLog(id);

  const game = games.find((g) => g.id === account?.activeGameId);

  const loadAccount = useCallback(() => {
    api<Account[]>('/api/accounts')
      .then((list) => {
        const a = list.find((x) => x.id === id);
        if (a) setAccount(a);
        else setError('Hesap bulunamadı');
      })
      .catch((e) => setError(e.message));
  }, [id]);
  useEffect(loadAccount, [loadAccount]);

  const loadConfig = useCallback(() => {
    api<ConfigResponse>(`/api/accounts/${id}/config`)
      .then((c) => {
        setConfig(c);
        setDraft(c.effective);
      })
      .catch((e) => setError(e.message));
  }, [id]);
  useEffect(() => {
    if (account) loadConfig();
  }, [account?.activeGameId, loadConfig]);

  useEffect(() => {
    if (game && !game.leaderboards.some((l) => l.metric === metric)) setMetric(game.leaderboards[0]?.metric ?? '');
  }, [game, metric]);

  const loadStats = useCallback(() => {
    if (!account) return;
    if (metric) api<LeaderboardEntry[]>(`/api/accounts/${id}/leaderboard?metric=${metric}&scope=${scope}&limit=10`).then(setBoard).catch(() => {});
    api<MatchRow[]>(`/api/accounts/${id}/matches`).then(setMatches).catch(() => {});
  }, [id, account?.activeGameId, metric, scope]);
  useEffect(() => {
    loadStats();
    const t = setInterval(loadStats, 10_000);
    return () => clearInterval(t);
  }, [loadStats]);

  const run = async (fn: () => Promise<unknown>, reload = true) => {
    setError('');
    try {
      await fn();
      if (reload) loadAccount();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (!account) return <p className={error ? 'error' : 'muted'}>{error || 'Yükleniyor…'}</p>;

  const copy = () => navigator.clipboard.writeText(account.overlayUrl).then(() => setNotice('URL kopyalandı'));

  return (
    <div className="stack">
      <a href="#/" className="muted">
        ← Hesaplar
      </a>
      <section className="card">
        <div className="row between">
          <div>
            <h2>{account.displayName || account.tiktokUsername}</h2>
            <div className="muted">@{account.tiktokUsername}</div>
          </div>
          <StatusBadge account={account} status={status} />
        </div>
        {status && (
          <p className="summary">
            {status.summary || '—'} · 👁 {status.viewers}
          </p>
        )}
        {status?.waiting && (
          <p className="muted small">⏸ Yayın bekleniyor: oyun duraklatıldı, yayın açılınca kendiliğinden devam eder. Simülatör kullanırsan 30 dakika boyunca oyun çalışır.</p>
        )}
        {status?.error && <p className="error small">{status.error}</p>}
        <div className="row">
          {account.isActive ? (
            <button className="ghost" onClick={() => run(() => post(`/api/accounts/${id}/deactivate`))}>
              Pasif yap
            </button>
          ) : (
            <button onClick={() => run(() => post(`/api/accounts/${id}/activate`))}>Aktif et</button>
          )}
          {account.tiktokEnabled ? (
            <button className="ghost" onClick={() => run(() => post(`/api/accounts/${id}/disconnect`))}>
              TikTok bağlantısını kes
            </button>
          ) : (
            <button className="ghost" onClick={() => run(() => post(`/api/accounts/${id}/connect`))}>
              TikTok'a bağlan
            </button>
          )}
          <button
            className="ghost"
            onClick={() => {
              const name = prompt('Görünen ad', account.displayName);
              if (name !== null) void run(() => api(`/api/accounts/${id}`, { method: 'PATCH', body: { displayName: name } }));
            }}
          >
            Adı düzenle
          </button>
        </div>
        {!account.tiktokEnabled && <p className="muted small">TikTok kapalı: hesap sadece simülatörle çalışır.</p>}
        {error && <p className="error">{error}</p>}
        {notice && <p className="muted small">{notice}</p>}
      </section>

      <div className="columns">
        <div className="stack">
          <section className="card">
            <h3>Overlay</h3>
            <div className="row">
              <input readOnly value={account.overlayUrl} onFocus={(e) => e.target.select()} />
              <button onClick={copy}>Kopyala</button>
              <button
                className="danger"
                onClick={() => confirm('Token yenilensin mi? Eski URL çalışmayı bırakır.') && run(() => post(`/api/accounts/${id}/rotate-token`))}
              >
                Token yenile
              </button>
            </div>
            <p className="muted small">
              OBS / TikTok LIVE Studio: Kaynak ekle → <b>Tarayıcı (Browser Source)</b> → URL'yi yapıştır, genişlik <b>1080</b>, yükseklik <b>1920</b>. Şeffaf arka plan için URL sonuna <code>?transparent=1</code>, sessiz için <code>?muted=1</code> ekleyin. Yayın veya bilgisayar kasıyorsa <code>?q=low</code> ekleyin (gölgeler kapanır); birden fazla eklerken <code>&amp;</code> kullanın: <code>?q=low&amp;muted=1</code>. Oyun değişse de URL aynı kalır. Yayın sırasında bu paneli kapalı tutun, önizleme de bilgisayarı yorar.
            </p>
            <label className="row small">
              <input type="checkbox" checked={preview} onChange={(e) => setPreview(e.target.checked)} /> Önizleme
            </label>
            {preview && (
              <div className="preview">
                <iframe title="overlay" src={`${account.overlayUrl}?muted=1&q=low&fps=15`} />
              </div>
            )}
          </section>

          <section className="card">
            <h3>Oyun</h3>
            <select value={account.activeGameId} onChange={(e) => run(() => api(`/api/accounts/${id}/game`, { method: 'PUT', body: { gameId: e.target.value } }))}>
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            {game && <p className="muted small">{game.description}</p>}
            <div className="row">
              {game?.commands.map((c) => (
                <button key={c.id} className="ghost" onClick={() => run(() => post(`/api/accounts/${id}/command`, { cmd: c.id }), false)}>
                  {c.label}
                </button>
              ))}
            </div>
          </section>

          <RotationEditor account={account} games={games} next={status?.nextGame} onSaved={setAccount} onError={setError} />

          <section className="card">
            <h3>Simülatör</h3>
            {account.isActive ? (
              <Simulator accountId={id} game={game} status={status} onError={setError} />
            ) : (
              <p className="muted">Simülatör için hesabı aktif edin (TikTok bağlantısı gerekmez).</p>
            )}
          </section>
        </div>

        <div className="stack">
          <section className="card">
            <h3>Oyun ayarları</h3>
            {config?.error && <p className="error small">Kayıtlı ayar geçersiz, varsayılan kullanılıyor: {config.error}</p>}
            {game && draft !== null && <ConfigForm schema={game.jsonSchema} value={draft} onChange={setDraft} />}
            <div className="row">
              <button
                onClick={() =>
                  run(async () => {
                    await api(`/api/accounts/${id}/config`, { method: 'PUT', body: { config: draft } });
                    setNotice('Ayarlar kaydedildi ve canlı uygulandı');
                    loadConfig();
                  }, false)
                }
              >
                Kaydet
              </button>
              <button
                className="ghost"
                onClick={() =>
                  confirm('Bu hesabın ayarları varsayılana dönsün mü?') &&
                  run(async () => {
                    await api(`/api/accounts/${id}/config`, { method: 'DELETE' });
                    loadConfig();
                  }, false)
                }
              >
                Varsayılana dön
              </button>
            </div>
          </section>

          <section className="card">
            <div className="row between">
              <h3>Lider tablosu</h3>
              <div className="row">
                <select value={metric} onChange={(e) => setMetric(e.target.value)}>
                  {game?.leaderboards.map((l) => (
                    <option key={l.metric} value={l.metric}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <select value={scope} onChange={(e) => setScope(e.target.value as 'daily' | 'all_time')}>
                  <option value="daily">Bugün</option>
                  <option value="all_time">Tüm zamanlar</option>
                </select>
              </div>
            </div>
            <ol className="board">
              {board.map((e) => (
                <li key={e.userUniqueId}>
                  <span>{e.nickname}</span>
                  <b>{e.value}</b>
                </li>
              ))}
              {!board.length && <li className="muted">Henüz kayıt yok</li>}
            </ol>
          </section>

          <section className="card">
            <h3>Son maçlar</h3>
            <ul className="list">
              {matches.map((m) => (
                <li key={m.id}>
                  <span className="muted small">{new Date(m.endedAt).toLocaleString('tr-TR')}</span> {matchSummary(m.result)}
                </li>
              ))}
              {!matches.length && <li className="muted">Henüz maç yok</li>}
            </ul>
          </section>

          <section className="card">
            <h3>Son 50 olay</h3>
            <ul className="log">
              {[...events].reverse().map((e, i) => (
                <li key={`${e.ts}-${i}`}>
                  <span className={`tag ${e.source}`}>{e.source === 'sim' ? 'SIM' : 'TT'}</span>
                  <span className="muted small">{new Date(e.ts).toLocaleTimeString('tr-TR')}</span> {e.text}
                </li>
              ))}
              {!events.length && <li className="muted">Olay yok</li>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
