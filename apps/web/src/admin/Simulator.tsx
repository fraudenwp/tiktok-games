import { useState } from 'react';
import type { AccountStatus } from '@canli/core';
import { post, type GameInfo } from './api';

const QUICK_COINS = [1, 10, 99, 299, 999];

/** Generic simulator: works for every game and every account, with or without a TikTok connection. */
export function Simulator({ accountId, game, status, onError }: { accountId: string; game?: GameInfo; status?: AccountStatus; onError: (m: string) => void }) {
  const [nickname, setNickname] = useState('Test Kullanıcı');
  const [comment, setComment] = useState('1');
  const [coins, setCoins] = useState(10);
  const [repeat, setRepeat] = useState(1);
  const [likes, setLikes] = useState(50);
  const [crowdUsers, setCrowdUsers] = useState(100);
  const [crowdRate, setCrowdRate] = useState(15);

  const user = nickname.trim() ? { nickname: nickname.trim() } : undefined;
  const send = (input: Record<string, unknown>) => post(`/api/accounts/${accountId}/sim`, { input: { ...input, user } }).catch((e) => onError(e.message));
  const preset = (presetId: string) => post(`/api/accounts/${accountId}/sim`, { presetId }).catch((e) => onError(e.message));
  const crowd = (on: boolean) => post(`/api/accounts/${accountId}/sim/crowd`, { on, users: crowdUsers, rate: crowdRate }).catch((e) => onError(e.message));

  return (
    <div className="stack">
      <label className="field">
        <span>Kullanıcı adı</span>
        <input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="boş = rastgele sahte kullanıcı" />
      </label>
      <div className="row">
        <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Yorum" />
        <button onClick={() => comment.trim() && send({ type: 'chat', comment })}>💬 Yorum</button>
      </div>
      <div className="row">
        <input type="number" min={1} value={coins} onChange={(e) => setCoins(Number(e.target.value))} style={{ width: 90 }} />
        <span className="muted">coin ×</span>
        <input type="number" min={1} max={200} value={repeat} onChange={(e) => setRepeat(Number(e.target.value))} style={{ width: 70 }} />
        <button onClick={() => send({ type: 'gift', coins, repeatCount: repeat })}>🎁 Hediye</button>
      </div>
      <div className="row">
        {QUICK_COINS.map((c) => (
          <button key={c} className="ghost" onClick={() => send({ type: 'gift', coins: c, repeatCount: 1 })}>
            {c}
          </button>
        ))}
        <button className="ghost" onClick={() => send({ type: 'gift', coins: 1, repeatCount: 20, giftName: 'Gül' })}>
          Gül ×20 (seri)
        </button>
      </div>
      <div className="row">
        <input type="number" min={1} value={likes} onChange={(e) => setLikes(Number(e.target.value))} style={{ width: 90 }} />
        <button onClick={() => send({ type: 'like', count: likes })}>❤️ Beğeni</button>
        <button className="ghost" onClick={() => send({ type: 'follow' })}>➕ Takip</button>
        <button className="ghost" onClick={() => send({ type: 'share' })}>↗ Paylaşım</button>
        <button className="ghost" onClick={() => send({ type: 'join' })}>👋 Katılım</button>
      </div>

      <div className="card inset">
        <strong>Kalabalık modu</strong>
        <div className="row">
          <label className="row">
            <span className="muted">Kullanıcı</span>
            <input type="range" min={30} max={200} value={crowdUsers} onChange={(e) => setCrowdUsers(Number(e.target.value))} />
            <span>{crowdUsers}</span>
          </label>
          <label className="row">
            <span className="muted">Olay/sn</span>
            <input type="number" min={1} max={200} value={crowdRate} onChange={(e) => setCrowdRate(Number(e.target.value))} style={{ width: 70 }} />
          </label>
          {status?.crowd ? (
            <button className="danger" onClick={() => crowd(false)}>
              Durdur
            </button>
          ) : (
            <button onClick={() => crowd(true)}>Başlat</button>
          )}
        </div>
      </div>

      {!!game?.presets.length && (
        <div className="row">
          {game.presets.map((p) => (
            <button key={p.id} className="ghost" onClick={() => preset(p.id)}>
              ⚡ {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
