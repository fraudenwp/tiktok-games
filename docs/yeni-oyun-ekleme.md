# Yeni oyun ekleme

Oyunlar koddan eklenir: her oyun `games/<id>/` altında bir klasör ve `games/registry.ts` içinde bir satırdır. Çekirdeğe (server, panel, overlay kabuğu) dokunmak gerekmez.

## 1. Şablonu kopyala

```bash
cp -r games/_template games/bilgi-yarismasi
```

Ortaya çıkan yapı:

```
games/bilgi-yarismasi/
├─ server/index.ts   # GameDefinition: ayar şeması, varsayılanlar, oyun motoru
├─ client/index.ts   # GameRenderer: PixiJS ile çizim
└─ test/*.test.ts    # vitest testleri
```

## 2. Kimlik ve isim

`server/index.ts` içinde:

```ts
export default defineGame<Config, State, View>({
  id: 'bilgi-yarismasi',        // klasör adıyla ve registry'deki id ile aynı olmalı
  name: 'Bilgi Yarışması',
  description: '...',
  version: 1,                   // State/Config şekli değişince artırın (eski snapshot'lar atılır)
  configSchema,                 // zod şeması → panelde form otomatik üretilir (.describe() = etiket)
  defaultConfig,
  createGame(ctx, restoredState) { ... },
  commands: [{ id: 'sonraki_soru', label: 'Sonraki soru' }],         // isteğe bağlı ek komutlar
  simulatorPresets: [{ id: 'dogru', label: 'Doğru cevap', events: [{ type: 'chat', comment: 'A' }] }],
  leaderboards: [{ metric: 'puan', label: 'Puan tablosu' }],
});
```

## 3. Kayda ekle

`games/registry.ts`:

```ts
{ id: 'bilgi-yarismasi', server: () => import('./bilgi-yarismasi/server/index'), client: () => import('./bilgi-yarismasi/client/index') },
```

Server'ı yeniden başlattığınızda oyun paneldeki oyun listesine gelir.

## 4. Motoru yaz (server)

`createGame(ctx, restoredState)` bir `GameInstance` döndürür:

| Metod | Ne zaman çağrılır |
|---|---|
| `onEvent(e)` | Her normalize olay: `chat`, `gift`, `like`, `follow`, `share`, `join`. Hediye serileri birleştirilmiş gelir: `coins = diamondCount * repeatCount` |
| `onStreak?(p)` | Devam eden hediye serisi (isteğe bağlı; kombo göstergesini kabuk zaten çizer) |
| `tick(dtMs)` | 20 Hz sunucu döngüsü |
| `getSnapshot()` | Overlay'e giden durum (~10 Hz, sadece değişince) |
| `serialize?()` | Kalıcı tam durum (yoksa `getSnapshot()`). Sunucu yeniden başlarsa `restoredState` olarak geri gelir |
| `getSummary?()` | Panel kartındaki tek satırlık özet |
| `onAdminCommand(cmd)` | `start`, `pause`, `resume`, `reset` + kendi komutlarınız |
| `onConfigChange()` | Ayar canlı değişti (`ctx.config` zaten güncel) |
| `dispose()` | Oyun değiştirildi veya hesap kapandı |

`ctx` size şunları verir:
- `config`: etkin ayar = varsayılan + hesap override'ı
- `rng`: seed'li, testte tekrarlanabilir
- `emit(fx, payload)`: tek seferlik efekt
- `ticker(text)`: spiker bandı
- `sound(id)`: `public/sfx/<id>.mp3`
- `store`: lider tablosu ve maç geçmişi, otomatik olarak `(hesap, oyun)` ile kapsamlı
- `log`

Kurallar:
- Durumu düz JSON tutun (Map/Set/Date yok). Snapshot ve restore böylece bedavaya gelir.
- Zamanı `tick(dt)` ile ilerletin, `setTimeout` kullanmayın (duraklatma ve testler kolay olur).
- Rastgelelik için sadece `ctx.rng` kullanın.
- DB'ye doğrudan erişmeyin, `ctx.store` kullanın.
- Ortak yardımcılar `@canli/core` içinde: `teamFromComment`, `ensureTeam`, `smallestTeam` (takım seçme ve dengeleme), `addContribution` / `roleAt` (en çok coin atan = rol), `hasWord`.

## 5. Renderer'ı yaz (client)

`client/index.ts` bir `createRenderer()` export eder:

```ts
export function createRenderer(): GameRenderer<View> {
  return {
    mount(app, shell) { /* shell.root'a çiz; app.ticker ile animasyon */ },
    onSnapshot(view) { /* son durumu uygula */ },
    onFx(fx, payload) { /* tek seferlik efektler */ },
    unmount() { /* ticker'ı kaldır, container'ı destroy et */ },
  };
}
```

`shell`'in sağladıkları:

| Öğe | Açıklama |
|---|---|
| `shell.avatar(user, size)` | Proxy'li, önbellekli dairesel avatar. Yüklenemezse baş harfler gösterilir |
| `shell.sound(id)` | Ses çalar |
| `shell.ticker(text)` | Spiker bandına yazar |
| `shell.safe` | TikTok güvenli alanı. Kritik bilgiyi `x < 940` ve `y < 1440` içinde tutun |

Kabuk ticker bandını, kombo göstergesini, sesleri ve yeniden bağlanmayı zaten yönetir.

**3D oyunlar:** Pixi sahnesi her zaman şeffaftır. Bir three.js canvas'ını `shell.underlay(canvas, { x, y, w, h })` ile Pixi'nin altına, sahne koordinatlarında bir alana yerleştirin. 3D render'ı `app.ticker` içinden çağırın (tek döngü). Avatarlar için `shell.avatarCanvas(user, size)` bir canvas döndürür; bunu `CanvasTexture` yapıp `loaded` çözülünce `needsUpdate = true` verin. Örnek: `games/futbol/client/scene3d.ts`.

Performans: her snapshot'ta nesne yaratmayın. Kullanıcı id'sine göre sprite'ları saklayıp yeniden kullanın, metinleri sadece değişince güncelleyin.

## 6. Test yaz

`@canli/core/testing` içindeki `createTestContext`, `testEvent` ve `MemoryGameStore` ile motoru DB ve socket olmadan test edin. Şablondaki uçtan uca test, simülatör olayından snapshot'a kadar gerçek hattı (`simToRaw` → `EventPipeline` → `GameHost`) kullanır. Kopyalayıp uyarlayın.

```bash
pnpm test
```

## 7. Dene

1. `pnpm dev`
2. Panelde hesabı açın ve oyunu seçin.
3. Simülatörle oynayın. TikTok bağlantısı gerekmez.
