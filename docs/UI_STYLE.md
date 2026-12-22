# 画面の見た目のきまり「スペース・ストリート・ポップ」

2026-12-14（画面ぜんたいの 刷新。前は 2026-11-23 の「ムーンベース・ポップ」）。**新しい画面・直す画面は、ここの部品とトークンだけで作る。**
世界観：**宇宙の まま、ポップに**。月の基地・星・いん石は のこし、色と形を ストリート・ポップ（ステッカー・グラフィティ・Y2K の「太い輪郭＋ベタ塗り＋かたい影」）に そろえた。
先生が キャラの絵を 太い黒の線・パキッとした塗り・高彩度の色（スニーカー・フード・ヘッドホン・ステッカー・ワッペン）に 作り直したので、画面も それに合わせる。
**並び・操作の場所・ゲームのきまり・文の中身は かえない（見た目だけ）。** 単元アプリの 紙（`.app-paper`）の 中は さわらない。

- トークンは `index.css` の `:root`（CSS 変数 `--cw-*`）。Tailwind からも同じ名前で使える（`tailwind.config.js`）。
- 部品は `catwars/components/ui/`（`import { Button, Card, ... } from './ui'`）。アイコンは `ui/icons/`。
- 手描き SVG の絵柄は `docs/ART_STYLE.md`（シール・バッジと同じ）。
- 見た目の 3つの 型：**面＝ベタぬり＋3px の 濃い輪郭＋下に かたい影（ぼかさない）**／**光＝役目の色の 3px 輪郭＋かたい影（ネオンの にじみは 使わない。「いま押す」ものだけ）**／**動き＝ポン（はねて 入る）**。

## 1. トークン

| 種類 | 名前 | 値・使いどころ |
|---|---|---|
| 地 | `--cw-bg-0` / `-1` / `-2` | `#120a2e`（いちばん奥）/ `#1d1150` / `#2a1670`。深い むらさき〜紺の 縦グラデ。`body::before/after` に 4つ角の きらきら（シアン・ピンク・イエロー）と うすい ハーフトーンの 点。`prefers-reduced-motion` では 動かさない |
| 面 | `--cw-surface` | `rgba(37,26,92,.96)`（`#251a5c`）。**ベタぬり**（すりガラス・blur は やめた）。`.cw-panel`・`.cw-card` |
| 面（濃） | `--cw-surface-strong` | `rgba(26,17,69,.97)`（`#1a1145`）。上の帯・下の出撃バー・押せない面 |
| 輪郭・影 | `--cw-ink` / `--cw-hard` / `--cw-shadow-panel` | `#0a0520`／`0 5px 0 3px var(--cw-ink)`（かたい影）／`0 0 0 3px ink, var(--cw-hard)`（3px の 輪郭＋かたい影）。上辺の 2px の ハイライト＝`--cw-top-light`（`inset 0 2px 0`）。**輪郭は box-shadow の ひろがりで 描く（レイアウトの 大きさは かわらない）** |
| 線（区切り） | `--cw-line` / `--cw-line-strong` | `rgba(192,150,255,.28)` / `.5`。面の中の 区切りだけ（面の 輪郭には 使わない） |
| 文字 | `--cw-fg` / `--cw-fg-2` / `--cw-fg-3` | `#f7f3ff` / `#d9cffa` / `#b3a6e0`。**3段だけ**。面の上の 比（計算ずみ・下の表）：fg 13.9〜17.3／fg-2 9.9〜12.9／fg-3 6.5〜8.5 |
| **色の役目** | `--cw-action` | シアン `#22e1ff`：**行動**（いま押す・出撃・すすむ） |
| | `--cw-reward` | イエロー `#ffd23f`：**ごほうび・星・コイン** |
| | `--cw-growth` | ミント `#5cf2a6`：**成長・学習・正解** |
| | `--cw-rare` | バイオレット `#c096ff`：**めずらしい・スキル** |
| | `--cw-danger` | コーラル `#ff6b80`：**注意・危険・敵** |
| | `--cw-cat` | オレンジ `#ff8a2b`：**ネコの側** |
| 役目の色の上の字 | `--cw-on-color` | `#14082e`。役目の色の ベタぬり（ボタン・チップ）の上の 字。どの役目の色の上でも 6.4:1 いじょう |
| 対戦だけ | `--cw-opp` | ピンク `#ff66c6`：**対戦の「あいて」**（自分＝`--cw-action` のシアンと 対。**同時対戦の画面（`VersusParts`）の中だけ**。ほかの画面の色分けには 使わない。`cw-tone-opp`・`--cw-lit-opp`・`Tone` の `'opp'`） |
| 字の族 | `--cw-font` / `--cw-font-pop` / `--cw-font-num` | 本文＝**M PLUS Rounded 1c**（500/700/800）／**見出し（h1〜h4）・ボタン・タイトル・カードの題＝Mochiy Pop One**（太い ポップ体。**1つの太さだけ**なので `font-synthesis: none`・太字の クラスは 効かない）／**数字・英字の ロゴ＝Bungee**（`font-cw-num`・`.cw-logo`。Orbitron は やめた）。`index.html` で `display=swap`。`.app-paper` の中の 見出しは かえない |
| 字の大きさ | `text-cw-12/14/16/20/28/40` | **6段だけ**。12＝注記（最小）・14＝本文・16＝強めの本文・ボタン・20＝見出し小・28＝見出し・40＝ロゴ・大きな数字。**12px 未満は使わない**。数字は `tabular-nums`（body に設定ずみ） |
| 角 | `rounded-cw-sm/md/lg/pill` | 10（チップ・小さな札）/ 16（ボタン・カード）/ 24（大きなパネル）/ 999（ピル） |
| 影 | `shadow-cw-panel` | 3px の 輪郭＋かたい影（ぼかさない） |
| 光 | `shadow-cw-lit-<役目>`（`--tone-lit`） | 役目の色の **3px の 輪郭＋かたい影**（`0 0 0 3px 色, var(--cw-hard)`）。ネオンの にじみは なし。「いま押す」ものだけ強調する。**面の 影と 重ねない**（`boxShadow` に `var(--cw-lit-…)`／`var(--tone-lit)` だけ 渡す。`var(--cw-shadow-panel), …` と 並べると 光が 輪郭の 下に かくれる） |
| 動き | `.cw-press` / `.cw-enter` / `.cw-reward-pop` | 押す＝`translateY(3px)`・影が 2px（0.08s）／**入る＝ポン**（`scale(.92)→1`・`cubic-bezier(.34,1.56,.64,1)` 0.28s）／ごほうび＝ステッカーが はねる（0.6s。光らせない）。**点滅しない**。`prefers-reduced-motion` では 止める（フェードだけ のこす） |

役目の色を 部品に渡すクラス `cw-tone-<action|reward|growth|rare|danger|cat|opp|neutral>`（`--tone`・`--tone-bg`（12% のうすい面）・`--tone-lit` が決まる）。

### 字の コントラスト（2026-12-14 計算。WCAG の 相対輝度。4.5:1 いじょう）

| 組み合わせ | 比 |
|---|---|
| `--cw-on-color` `#14082e` ＋ 役目の色（action／reward／growth／rare／danger／cat／opp） | 12.0／13.2／13.3／8.2／6.9／8.1／7.2 |
| fg / fg-2 / fg-3 ＋ `--cw-surface` `#251a5c` | 13.9 / 10.3 / 6.8 |
| fg / fg-2 / fg-3 ＋ `--cw-surface-strong` `#1a1145` | 15.9 / 11.8 / 7.8 |
| fg / fg-2 / fg-3 ＋ `--cw-bg-2` `#2a1670`（いちばん明るい地） | 13.3 / 9.9 / 6.5 |
| 役目の色の 字 ＋ `--cw-surface`（action／reward／growth／rare／danger／cat／opp） | 9.6／10.5／10.7／6.6／5.6／6.5／5.8 |
| 役目の色の 字 ＋ `--tone-bg`（12%）を 面の上に のせた 色（上と同じ順） | 7.5／8.2／8.2／5.3／4.7／5.5／4.8（濃い面の上は 5.0〜9.5） |

danger `#ff5d73`・opp `#ff4fb8`・rare `#b98aff` では 4.5:1 に 足りない組み合わせが あったので、`#ff6b80`・`#ff66c6`・`#c096ff` に 少しだけ 明るくした。
**チップ・ボタンは 役目の色の ベタぬり＋濃い字**（上の 1行目）なので、`--tone-bg` の上に 役目の色の 字を のせるのは「うすい面の 見出し・選んだ札」だけ。

役目の色の 使い分けは 下の「色の役目」。

### 色の役目（画面ごとに変えない）

行動＝シアン／ごほうび・星・コイン＝イエロー／成長・学習・正解＝ミント／めずらしい・スキル＝バイオレット／注意・危険・敵＝コーラル／ネコの側＝オレンジ。
**ほかの色は 系統色（ネコ 8系統の `accent`）と、シール・バッジ・施設・ネコ・ボスの絵の中だけ。** 枠の色で 画面の項目を 色分けしない
（枠は 濃い輪郭。アイコンの色と「いま押す」の 光だけ 役目の色）。

## 2. 部品（`catwars/components/ui/`）

| 部品 | 使い方 |
|---|---|
| `Button` | `variant`＝primary（いま押す）・reward（ごほうび）・danger・secondary・ghost・success。`size`＝sm/md(48)/lg(56)/xl(64)/hero(96)。**最小 44px**。**役目の色の ベタぬり＋3px の 濃い輪郭＋下に かたい影（5px）**。押すと 3px 沈む。secondary／ghost は 面の色＋輪郭。`hero` は 斜めの ハイライト（ステッカー風）を 1本（`.cw-btn-hero::after`。うごかない）。押せないときは `lockReason`（鍵＋わけの文）か `locked`。`disabled` は押せない（onClick を止める） |
| `Panel` | ベタぬり＋輪郭＋かたい影の 1枚（角 24）。`strong` で濃く |
| `Card` | 押せるカード（角 16）。左に 絵（`icon="cats"` などのアイコン名か 絵。輪郭つきの 札）・題（ポップ体）・説明（2行まで）・右に 状態（`right`）。`lockReason` で 🔒。`media`＝下地なしの 大きな 図・`children`＝題と 説明の 下に ならべる 中身。押すと 3px 沈む |
| `TitleBar` | 画面の上の帯（濃い面＋下に 太い 輪郭とかたい影）。**もどる（44px 以上の的）＋題＋右に数**。全部の画面で これを使う |
| `StatPill` | 💠⚡🪙🔥 の数。ステッカー（輪郭 2px・かたい影）。アイコン＋Bungee の数字 |
| `Chip` | **ステッカー**（角 10・輪郭 2px・役目の色の ベタぬり・濃い字・かたい影 2px・12px）。`tone` で 役目の色。`neutral` だけ 濃い面＋明るい字 |
| `SectionTitle` | 小見出し（14px・ポップ体）。左の たて線は やめて、**太い 下線（4px・役目の色の マーカー線）** |
| `ProgressBar` | 進み具合（中の 太さ 8＋ふちどり 2px・上に ハイライト）。0〜1 |
| `Segmented` | 横ならびの えらぶボタン（ラジオ。56px 以上）。えらんだ札は 役目の色の 3px 輪郭 |
| `Disclosure` | たためる枠。見出し（52px）を押すとひらく。情報が多い画面は これで減らす。**長い説明文は ここに たたむ** |
| `Notice` | ひとことの お知らせ（めやす・注意・ひらけない わけ）。左に アイコン・文は 14px いじょう。色は 役目の色（`tone`） |
| `ScrollFade` | 横に ながす 列。はみだした ぶんが あるあいだ 右はし（左はし）に フェードを 出す（全部 入るときは 出ない）。陣地づくりの 施設カードの 列 |
| `ConfirmDialog` | 確認モーダル。`variant`＝primary・reward・danger |
| `ScreenBackdrop` | 画面のうしろの絵の差しこみ口（下を見よ） |
| `PopVideo`・`PopVideoOverlay` | **動画の 差しこみ口**（§10）。無くても 動く |
| `FacilityImg` | 施設の PNG（`public/assets/sprites/`）。施設を出す所は 絵文字でなく これ |
| `Icon` | 手描きアイコン。`<Icon name="sortie" size={32} />` |

アイコン（`ICON_NAMES`）：sortie（出撃）・cats（ネコ部隊）・collect（あつめる）・buff（バフ）・expedition（遠征）・friend（なかまの基地）・versus（対戦）・
credit（💠）・energy（⚡）・coin（🪙）・streak（🔥）・star・lock・back・heal（かいふく）・rage（げきおこ）・settings・check・warn・bulb（ヒント）・crown・
chevron・dex・medal・capsule・album・ribbon・shard（かけら）・enemy・target・
wings・cloud・swarm・wall・shield・tower・bow・power・helmet・boot・orb・dragon・comet・bomb・chartup・home（第3段で 足した。遠征の ルール・出撃バフ・敵の とくちょう の 絵文字の かわり）。
データの 絵文字（遠征の ルール `rule.icon`・バフ `BUFF_CONFIG.icon`・敵の とくちょう）は 画面に 出さない：`ui/iconMap.ts` の `RULE_ICON`・`BUFF_ICON`・`TRAIT_ICON` で アイコンに 引く（`iconOr(map, key)`）。足すときは 32×32・紺のりんかく太さ 2・ベタぬり・右下に影・左上にハイライト。

### 背景・エンブレム・カプセルの差しこみ口（絵は あとから 足す）

絵が無いときは 地（グラデ＋きらきら）だけで きれいに出る。**同じ名前で上書きしない**（新しい名前で足して `ScreenBackdrop.tsx` などを書きかえる）。

| もの | 置き場所（`.webp` が先・無ければ `.png`） | 出る所 |
|---|---|---|
| 背景 | `public/assets/bg/bg-<home\|stage\|expedition\|collection\|friend\|versus>.webp` | `<ScreenBackdrop name="..." />`。opacity .55・下に向かって暗くなる重ね |
| エンブレム | `public/assets/emblem/emblem-catwars.webp` | ホームのロゴの左（無ければ 出撃のアイコン。動画 `home-loop` が あれば 動画が 先） |
| カプセルの機械 | `public/assets/capsule/capsule-machine.webp` | あつめる → カプセル（無ければ カプセルのアイコン） |

## 3. 使い方の例

よい例：

```tsx
<div className="cw-screen h-[100dvh] flex flex-col">
  <ScreenBackdrop name="stage" />
  <TitleBar title="ステージをえらぶ" onBack={onBack} right={<Chip tone="growth">3/8 章クリア</Chip>} />
  <div className="flex-1 overflow-y-auto cw-scroll px-4 cw-enter">
    <Panel><SectionTitle tone="danger">ボス</SectionTitle> ... </Panel>
    <Disclosure title="出てくる 敵" icon="enemy" defaultOpen> ... </Disclosure>
  </div>
  <Button variant="primary" size="xl" fullWidth>出撃メンバーを えらぶ →</Button>
</div>
```

わるい例（やらない）：

```tsx
<span className="text-[10px] text-white/40">…</span>          // 12px 未満・white/NN の文字色
<div style={{ boxShadow: '0 0 24px -8px #38bdf8' }}>…          // ネオンの にじみ・16進の光（輪郭＋かたい影の トークンを使う）
<div style={{ background: '#1f2937', border: '2px solid #ef4444', color: '#9ca3af' }}>…  // 16進の直指定・役目のない色
<button className="px-2 py-1 text-xs rounded">…</button>         // 的が 44px 未満・角が 4段の外
<button>← もどる</button>                                      // 上の帯は TitleBar を使う
<span>⚔️ 出撃</span>                                           // 画面の絵文字は Icon か 絵に（文の中の小さな絵文字は よい）
<div className="bg-black/85">                                    // 黒一色の面。ベタぬり＋輪郭の Panel・Card を使う
```

## 4. 点検（直したら）

- 12px 未満の文字が 0・ボタンやリンクが 44×44px 以上・文字が面の上で 4.5:1 以上（大きい文字は 3:1。押せない表示だけ 例外）。
  Playwright で DOM を数える（1024×768 と 768×1024 の両方）。第1段の画面（ホーム・範囲えらび・ステージえらび・出撃メンバー・あつめる）・第2段の画面（陣地づくり・戦闘・解答画面の入れもの・結果）・第3段の画面（遠征・なかまの基地・対戦・ネコ部隊・バフ・なかまをよぶ）は 全部 0（解答画面の白い紙の中＝`apps/` と、盤面の 地形の 絵文字は 数えない）。
- 写真と 数えは `node scripts/e2e/popui.mjs`（`TAG=before|after`・`docs/shots/pop-ui-<TAG>-*.png`。ホーム・ネコ部隊・あつめる・遠征・範囲・ステージ・出撃メンバー・戦闘を iPad 横 1180×820 と スマホ縦 390×844 で。12px 未満の字・44px 未満の的を 数える）と `node scripts/e2e/portrait.mjs`。
- 背景の絵が無い状態で崩れないこと（いまは 無い）。仮の絵（単色の png）を置いて 差しこみ口が効くことも 確かめる（仮の絵は コミットしない）。
- `npm run check`。数値は 変えないので balance 系は 流さない（`npm run test:progress` だけ）。

## 5. 戦場・解答画面・結果（第2段 2026-11-23 で作りかえた）のきまり

- **`.cw-screen` は `position: relative` を持つ。** `absolute` / `fixed` の入れもの（ブリーフィング・結果・解く画面の暗転）には付けない（付けると 流れの中に 入って 戦場が つぶれる）。字の族は body が持っているので 付けなくてよい。
- **戦闘の画面**（`BattleScene`）：上の帯は `TitleBar`（章・段・脅威は `Chip`、⚡ は `StatPill`、「たいきゃく する」は `Button` sm）。
  下の操作は 2段で **的は 48px いじょう**：上＝まほう（`かいふく`／`げきおこ`＋「＋60⚡」）、下＝出撃するネコ（96×76）・強化・たてる（壁・砲台・キャンプ）。
  ⚡ が足りない・押せないときは `disabled`／`aria-disabled`（面を暗く・字を `--cw-fg-3`）。ネコへの めいれい（とつげき・まもる・たいき）は 盤面の中ではなく 画面の上に `Panel` で出す（盤面は 縮むので 的が 小さくなるため）。
- **問題カード**（`ProblemCards`）：下の操作の すぐ上に 横ならび。3まいの色の役目＝やさしい＝成長（ミント）・ふつう＝行動（シアン）・むずかしい＝めずらしい（バイオレット）。枠は 線のまま、色は 帯の ことばだけ。
  ⚡ が足りないときは `cw-card-on` ＋ `cw-nudge`（ゆっくり ふくらむ。ゆれない）。手札の高さは BattleScene が `--cw-hotbar-h` に入れる。
- **ネコ・敵の絵の大きさ**：sim の座標・当たり・箱は 変えず、絵だけ `utils/drawSize.ts` の 表で 決める（強いほど 大きい。`docs/REBUILD_SPEC.md` §17）。足もとを そろえる・絵は タップを とらない・HP バー・しるしは 別の 層で 絵の 上に そろえる。
- **解答画面の紙**（`.app-paper`）：`apps/` は 変えず、`index.css` で 入れものだけ 直す。筆算（`.simulator-container`）は「ばんめん 600px ＋ テンキー 400px」の 横ならびなので、
  紙を 1000px まで ひろげてテンキーを 340px に せばめ（横 960px 以上）、せまい画面（縦）では たてに ならべる。低い画面（高さ 820px 以下）では テンキーと「チェック」を ひくくする。
  ばんめんの 入れものは 中央ぞろえだと はみだした左が 見えなくなるので 左ぞろえ＋自動の 横余白。
- **結果画面**：`Panel` strong の 1枚。上＝章の名前、主役＝星（大）と 💠（40px）、ボタンは 下に 固定（`reward`＝勝ち・`secondary`＝まけ）。勝ちは `cw-reward-pop` とゴールドの光、まけは 責めない（ネコのアイコン・赤を使わない）。
  遠征・なかまの結果の枠（`ExpeditionResultNote`・`FriendResultNote`）・`GainsSummary`・`NewSkillNotice` も `Panel`。

## 6. 第3段（2026-11-23）で そろえた画面

遠征（`ExpeditionScreen`）・なかまの基地（`FriendScreen`）・対戦（`VersusParts` の 全部）・ネコ部隊（`ArmyRosterScreen`・`SkillList`）・出撃バフ（`DailyBuffsPanel`）・なかまを よぶ（`ExchangePanel`）・
陣地づくりの 施設カードの 列・ErrorBoundary・体験ブロックの 画面（`index.tsx`）。**これで 画面の 見た目の 作りかえは ぜんぶ おわった。** 新しい画面も 同じ 部品で 作る。

- **遠征**：背景 `expedition`。主役は 今週の ルールの `Panel`（ルールの アイコン 56px・名前 28px・ひとこと）。学級の目標は `ClassGoalBar`。出撃ボタンは 下の 固定バー（`Button` xl）。
- **なかまの基地**：背景 `friend`。A・B・C は `Card`（`media` に 基地の ちいさな ず＝トークンの 色：コア＝action・砲台＝danger・電撃＝reward・かべ＝fg-3・キャンプ＝growth。下に 施設の 絵の `Chip`・敵の `Chip`）。「せめる」は `Button` md（48px）。
- **対戦**：背景 `versus`。**自分＝シアン（`--cw-action`）・あいて＝ピンク（`--cw-opp`）**。この色は 対戦の 画面の 中だけ（コア・ネコの ふち・スコアバー・「あいて」の 文字）。
  メニューは「とく → おく → みる」の 3つの `Chip` と 一行の 説明、くわしい あそびかたは `Disclosure`。へやの きごうは Orbitron の 大きな 数字（ホスト 56px）。
  ラウンドの 表示は 上の帯の 下の `PhaseSteps`（いまの だんかいだけ 光る）。`TitleBar` の もどる は「やめる」（`backLabel`・`backTestId`）。
  **おく画面の 盤面は 1まいの 面として 押す**（`data-testid="place-surface"`。1ますは 26px 前後で 44px に できないので、ますごとの ボタンには しない。水色の ますは 目印の 絵）。
  ネコの 札（置く・えらぶ）は 52px いじょう。盤面の 地形（`TerrainLayer`）の 絵文字は ゲームの 絵（12px いじょうには した）。
- **ネコ部隊**：系統の カードは `cw-card` に 系統色（`accent`）を `--tone` で わたす（字の 色には 使わない＝暗い色は 読めないため）。かけら・スキルの ★は アイコン。しくみの 説明は `Disclosure`。
- **出撃バフ・なかまを よぶ**：オーバーレイは `fixed inset-0`（`cw-screen` を 付けない。付けると `position: relative` で 流れの 中に 入り 画面の 下に 出る）。
  バフの 絵文字は `BUFF_ICON`。段の 色の 役目＝T1 ふつう・T2 行動・T3 めずらしい・T4 ごほうび。
- **陣地づくりの 施設カードの 列**：よこ長（900px〜）は カードを 100px（1200px〜は 128px）・出撃ボタンの 列を 210px（1200px〜は 260px）に して 7枚が 全部 入る。入らない 幅（たて長など）は `ScrollFade` で 右はしに フェード。
- **残して よい もの**：戦場の 盤面（格子・地形・ヒットの光・弾）・ネコ／敵／施設／シールの 絵の 中の 色・文の 中の 小さな 絵文字（💠⚡🪙 など）。ほかの 16進の 色・`text-[10px]`・`text-white/NN`・gray は 0。

## 7. 絵を とりこむ（背景・しるし・カプセル）

絵は 持ち主が Gemini などで つくって あとから 足す。置く道具は `scripts/import-art.mjs`（`sharp` を 開発用に 足した：WebP への へんかんと ふちからの 白消しに 要る。画面の プログラムには 入らない）。

```bash
node scripts/import-art.mjs ~/Downloads/bg-home.png bg-home          # 1まい
node scripts/import-art.mjs ~/Downloads/art/                          # フォルダ（<名前>.png / .jpg が あるものを まとめて）
node scripts/import-art.mjs ~/x.png capsule-open --dry                # 書かずに 確かめる
node scripts/import-art.mjs ~/x.png bg-home --as bg-home-2            # すでに ある 絵は 上書きしない → あたらしい 名前で 足す
```

| 名前 | 置かれる 場所 | へんかん | 画面 |
|---|---|---|---|
| `bg-home` `bg-stage` `bg-expedition` `bg-collection` `bg-friend` `bg-versus` | `public/assets/bg/<名前>.webp` | 横 1600px（小さければ そのまま）・品質 82 | `ScreenBackdrop` |
| `emblem-catwars` | `public/assets/emblem/emblem-catwars.webp` | 512px・白い 背景を 消す | ホームの ロゴの 左 |
| `capsule-machine` | `public/assets/capsule/capsule-machine.webp` | 512px・白を 消す | あつめる → カプセル（機械の 絵。回すあいだ ゆれる） |
| `capsule-open` | `public/assets/capsule/capsule-open.webp` | 512px・白を 消す | カプセルを 回して シールが 出る ところの 上（ひらいた カプセル）。無ければ 今までの 演出だけ |

- 白消しは「**ふちから つながっている 白**」だけ（キャラの 中の 白・目・ハイライトは のこる）。入力に もともと 透明が あれば そのまま。消えた わりあいが 2% 未満 / 85% 超 のときは 注意を 出す（`--tol` で ずれの 大きさを 変える。既定 28）。
- **同じ名前で 上書きしない**（端末に 古い絵が 1年 のこることが ある）。`--as` で 新しい 名前で 足して、`ScreenBackdrop.tsx`（背景）・`HomeEmblem`（`CatWars.tsx`）・`CollectionScreen.tsx`（カプセル）の 名前を 書きかえる。
- **2026-12-14：先生の 新しい絵（背景6・しるし・カプセル2）を 置いた**（`bg-*.webp`＝1376×768・`emblem-catwars.webp`・`capsule-*.webp`。名前も 場所も 今までの 差しこみ口のまま＝コードは かえていない）。しるし・カプセルは 白を 消したあと **絵の まわりの 余白を 切る**（`import-art.mjs`。横長の 元絵でも 小さく ならない）。絵の 表は `docs/ART_LIST.md`。
- **施設の 絵**（コア・発電所・兵舎・キャンプ・壁・砲台・電撃トラップ）は `import-pop-sprites.mjs` で `public/assets/sprites/pop/facilities/fac-*.webp`（320×320・透過）。読むのは `FacilityImg.tsx` の `FACILITY_SPRITE` だけ（戦場の 建物も ここを 見る）。
- 背景は 下に むかって 暗く 重ねる（字が 読める）ので、明るい 絵でも 読める。置いたら `npm run build` と 画面を 見て 確かめる（絵が 無い 状態でも 崩れない）。

## 8. 案内役「スケにゃん」（2026-12-09 作成・2026-12-14 に「サクにゃん」から差しかえ）

案内役は ネコ軍団 近接系1段目と 同じ「スケにゃん」（はじめての あんない `welcome` は §12）（赤いバンダナの オレンジの トラネコ）。設定は「月の ストリートを スケボーで すべる ネコ・クルーの リーダー。はじめて来た子に 戦いかたを おしえる 先ぱい」、一人称は「ぼく」。

チュートリアルの 案内役。部品は `catwars/guide/`（`GuideTour`＝アプリの いちばん上に 1つ・`GuideHelp`＝上の帯の「？」ボタン・`GuideFaceImg`＝顔）。中身は `guide/guides.ts`（`docs/REBUILD_SPEC.md` §7a）。
- 画面の 上の帯は `<TitleBar help="base" />` のように **`help`** に 画面の id を わたす（「？」が 右はしに 出る。44×44px）。その画面に はじめて来たとき 自動で 出すには `useFirstVisitGuide('base')`。
- 光る枠で 示したい 部品には `data-guide="名前"` を つける（`guides.ts` の `target`）。枠は `.cw-guide-ring`（行動の色の 線＋まわりを うす暗く。点滅しない）。会話の パネルは `Panel strong`・ボタンは `Button` sm（44px）・字は 16px（本文）／14px。
- 絵の 差しこみ口は `public/assets/guide/sukenyan-<顔>.webp`（320×320・透過・胸から上）。読めなければ むかしの `sakunyan-<顔>.svg`。**同じ名前で 上書きしない**。いまの smile は serious と 同じ絵（先生の 4まいめが 来たら 新しい名前で 足す）。
- 戦場の「出せる場所」：`.cw-reach`（うすい行動の色）。ネコを えらぶと `.is-armed`（すこし 濃く・枠線）。

## 9. スマホ縦のバトル画面（2026-12-13 先生の写真から）

**条件は `(orientation: portrait) and (max-width: 600px)` のときだけ**（`catwars/utils/usePortraitPhone.ts` の `PORTRAIT_PHONE_QUERY`・`index.css` の @media と同じ）。iPad・横の 見た目は 変えない（`BattleScene` の `compact`）。
先生の写真（iPhone・体験版・第1章）では、戦場が 画面の 4分の1ほどで、問題カード・ズーム・知らせ・案内・体験の帯が かさなり、むずかしさの字が 1文字ずつ 縦に ならんでいた。

- **上から順に、かさならない**：上の帯 → 戦場（`flex-1`。画面の ほぼ半分）→ 問題カードの 横1列 → 下の操作（タブ）。順番は CSS の `order`（`ProblemCards` は 同じ場所で 作ったまま。手札の 状態を 回転で 失わない）。
- **上の帯**：章・⚡・「たいけん」（体験版だけ。押すと「おわる？」に かわり 4秒で もどる）・「たいきゃく」（上の すみ。44×44 のアイコン。押すと アプリの中の `ConfirmDialog`。確認の あいだは 戦闘を とめる）・「？」。
  段・脅威・サポートの 札は 戦場の 左上に（タップは とおす）。**kit の 体験の帯（`TrialBanner`。下に fixed・z-index 9990）は 戦闘のあいだ CSS で かくす**（`body.cw-battle-compact`）。下の ボタンを ふさぐため。
- **戦場**：ズームの ＋ − ⟳ は 出さない（2本指で できる）。「ぜんたいを 見る」1つだけ（44px）を 右下の すみに。**知らせは 戦場の 上はしの 細い帯 1つだけ**（優先：知らせ（2秒で きえる）＞ 使い中の まほう／たてもの ＞ はじめの「ネコを えらんで 水色を タップ」＞ 「2本指で うごかす」）。
  「2本指で〜」は はじめての 5秒だけ（`SAVE_KEYS.pinchHint`・端末にだけ）。案内役が 出ているあいだは 出さない。
- **問題カード**（`ProblemCards` の `strip`）：3まいを 同じ はばで。上に 色つきの 横長ラベル（やさしい＝ミント・ふつう＝シアン・むずかしい＝バイオレット。横書き 1行）・⚡の 数は 20px・項目名（14px）と 単元名（12px）は 2行まで。
  **ことばの きれめで 行がえ**（`ui/PhraseText`：`Intl.Segmenter` で わけて `<wbr>`・`word-break: keep-all`）。「といて⚡を ためよう」「れんぞく」「のこり」の 札は 戦場の 左下に うかべる（高さを とらない）。
- **下の操作は タブ**「ネコ」「たてもの」「じゅもん」（いちどに 1つだけ。はじめは「ネコ」）。中は 4れつの ます（1つ 60px いじょう）。⚡の数は 各ボタンの 中に。えらんだ ネコは `cw-card-on` の わく。「強化」は ネコの タブの 最後（ネコを えらぶまでは 押せない）。
  ネコ・たてもの・じゅもんは **どの タブも 同じ高さ**（`dockRows`＝（ネコの数＋強化）÷4 の 切り上げ）。切りかえで 戦場の 大きさが かわって 盤面が 動かない。
- 12px 未満の文字 0・押せるものは 44px いじょう・コントラストは 今までどおり。確かめは `scripts/e2e/portrait.mjs`（Playwright。iPhone 13・375×667・iPad 横。体験版で 第1章。使いかたは ファイルの先頭）。

## 10. 動画の 差しこみ口（2026-12-14）

先生が 動画生成で 作った 短い動画を **あとから 置く**。置き場は 共通の `learning-media`（`https://learning-media-snowy.vercel.app/videos/catwars/<name>.webm`（先）→ `.mp4`）。
`MEDIA_BASE` は `ui/media.ts` の 1か所。**`public/` に 動画を 入れない**（直すたびに 保存されて Vercel の容量を 使う）。置き場の ファイルは 上書きせず、変えるときは 新しい名前で足して `name` を かえる。
**動画が 無くても 今までどおり 動く**（読めなければ 何も 出さない）。

きまり（`ui/PopVideo.tsx`）：
- 音なし（`muted`）・`playsInline`・`loop` は 指定の ときだけ・`preload="none"`（その場面に なってから 読む）。
- **「動きを減らす」か データ節約（`navigator.connection.saveData`）なら 出さない**（取りにも いかない。代わりの絵 `fallback` か 何も 出さない）。
- **読めない（404・エラー・4秒 はじまらない）なら すぐ 消えて 今までの 画面**。読めるまでは 場所を とらず 押せるものを ふさがない。
- **動画を 待って 先に すすめない 作りに しない**。全面に 重ねる ものは `PopVideoOverlay`：読めるまでは 見えない・「とばす」（44px）か タップで とじる・最長 3秒で 自動で とじる。
- 初回の JS に 重く しない（`PopVideo` は 小さな 1部品。動画の 中身は 通信で あとから）。

| 名前 | 場面 | 出し方 |
|---|---|---|
| `home-loop` | **ホームの 背景**（`home/HomeBackdrop.tsx`。2026-12-15 から。前は ロゴの 横の 小さな ループ） | 全面・ループ・`blur(10px)`＋`brightness(.5)`＋暗い グラデで 文字が 4.5:1 を 割らない。タブが 見えない あいだは 止める（visibilitychange）。出ない間は 今までの 背景（`ScreenBackdrop`）。ロゴの 横は 静止画の エンブレム（同じ 動画を 2か所に 出さない＝小さな ループは やめた）。置いた 動画：月の クルー基地（480×480・16秒） |
| `opening2` | **オープニング**（`intro/Intro.tsx`。2026-12-16 から。前の `opening`〈10秒〉は 置き場に のこす） | **ひらくたび 毎回**（1日1回を やめた）・1st と 2nd を つないだ 17.8秒・720p・**音つき**・全面・音なしで 自動再生・「🔊 おと」（おして 音を 出す。オンに した子は 次も オン＝端末にだけ `SAVE_KEYS.introSound`。ブラウザが 音つきの 自動再生を ことわったら 音なしで はじめる）と「とばす」（どちらも 44px）・画面を 押しても とばせる。読めない・「動きを減らす」・データ節約は タイトルへ。**最長 22秒で 自動で すすむ**（待たせない）。メインの JS に 入れない（`index.tsx` で CatWars を 裏で 読みこみながら 出す） |
| `sortie` | 出撃の関門を 通ったあと・戦闘の画面の 上に 重ねる（`CatWars.tsx` の 3つの `BattleScene` の となり） | `PopVideoOverlay`（`fit="contain" bg="#f2f2f2"`＝スマホ縦でも 切れない・動画の 白っぽい 地と 同じ色）。置いた 動画は 3秒に はやおくり（960×540）。最長 3秒・タップで とばす・**その日は 1回**（日本時間・端末にだけ `SAVE_KEYS.popVideo`。動画が 実際に 出たときに 覚える） |
| `victory` | 勝った 結果の 画面の 上のすみ（`BattleScene`） | 1回・144×81px（横長のまま。3人の ハイタッチが 切れない）・ステッカー風の ふち。動画は 640×360・5.5秒（1.8倍） |
| `evolve` | 結果の「進化！」の 行（`LevelUpSummary`） | 進化した ネコだけ・1回・48px。動画は 正方形 360×360・5.5秒 |
| `capsule-open` | カプセルを まわして シールが 出る ところ（`CollectionScreen` の `CapsuleTab`） | 今の 絵の 上に 1回。無ければ 今のまま。動画は 640×360・4.7秒 |
| `guide-hello` | 案内役の 会話の 1こま目の 顔（`guide/GuideTour.tsx` の `GuideHello`。96px） | その日 はじめてだけ。無ければ いつもの 顔。動画は 正方形 320×320・7秒（白い地なので 丸い ふちと 枠線を つけた） |

**置き場の ファイル（2026-12-14 に 先生の 動画6本を 置いた）**：`learning-media` の `public/videos/catwars/<name>.webm`（VP9・crf 36）と `.mp4`（H.264 main・yuv420p・faststart）。音なし。元は 1280×720・24fps・音つき。使う大きさに 切って 縮めた（ホーム・案内役・進化は 正方形）。上書きしない（変えるときは 新しい名前で足して `PopVideoName` を かえる）。

確かめは `node scripts/e2e/popvideo.mjs`（Playwright。置き場を route で まねる：404／webm あり／「動きを減らす」／データ節約。とばす 44px・3秒で とじる・その日 2回目は 出ない）。

## 11. ホームの 4つの 大きな ボタン・スマホの 陣地づくり・たいけんの しるし・ダブルタップ・オープニング（2026-12-15）

**ホーム**（`CatWars.tsx` の `view==='home'`）：「つぎに やること」1まい（`utils/nextStep.ts`＝パトロール → 主 → 区画 → 章 → カプセル → 遠征 → くんれんじょう の じゅん。通信は 足さない）→ **4つの 大きな ボタン**（`home/HomeGroups.tsx`）→ きょうの 3つ・学級メーターは 小さく。
- たたかう（出撃・月の ちず・パトロール・遠征）／そだてる（ネコ・基地・研究所・くんれんじょう・バフ・傭兵）／あつめる（そのまま 図鑑の 画面）／なかま（なかまの 基地・対戦）。中の 画面は `GroupScreen`（`hub-<group>` を 押すと 開く・`group-back` で ホーム）。体験で 使えない ものは 🔒（`trialAllows`）。
- 新しい 入口を 足すときは どの ボタンに 入れるか きめる（ホームに カードを ならべない）。e2e は `scripts/e2e/lib/hub.mjs` の `hubTid(page, id)` で 中の カードに 行く。
- 背景は `home-loop` の 動画（§10）。

**スマホ縦の 陣地づくり**（`BaseBuilder`）：注意の チップは 1行（14px）の「動かせる x/y」に まとめ、くわしい 説明は 電球の ボタン（44px）で ひらく。盤は 自陣ゾーン＋3列だけを 切りとって 大きく（マス 約30px）。施設の カードは 小さく（104px）。出撃ボタンは いちばん 下に 固定で かさならない。**iPad 横は 変えない**。TitleBar の もどる の 文字は 幅 420px 未満で かくす（矢印だけ・aria-label は のこす）。

**たいけんの しるし**（`ui/TrialChip`）：kit の 下の 帯（`.lak-trial-banner`）は `index.css` で ぜんぶ かくす（下の ボタンを ふさぐため）。代わりに TitleBar の よこに 44px の「たいけん」。押すと「きろくは のこらないよ・おわる／つづける」（`ConfirmDialog`・おわる＝kit の `endTrial`）。戦闘の 上の 帯は 自前の `trial-chip-battle`（TitleBar に `noTrial`）。

**ダブルタップで 出す**：出撃の ネコの ボタンを えらんだ まま もういちど 押すと、出せる ますの うち いちばん 前（敵に 近い 列）で レーンの まん中に 近い ますに すぐ 出る（`utils/quickDeploy.ts`）。出せる ますの 判定は 今までどおり `sim` の `inDeployReach`（`reachCells` / 対戦の `placeableCells`）の 1か所。無ければ いつもの 「出せないよ」。ますを えらんで 出す やりかたも そのまま。sim は さわらない。`npm run test:quick`。

**オープニング → タイトル → ホーム**（`intro/Intro.tsx`・`index.tsx`。2026-12-16 に 毎回・GAME START に かえた）：ひらくたび オープニング（§10 `opening2`・毎回・とばせる）→ タイトルの 絵（`public/assets/title/title-catwars.webp`）。**タイトルは 自動では すすまない**：大きな「GAME START」（シアン・44px いじょう・Enter でも）を 押すと ホーム。タイトルの 上に「だれで あそぶか」の 札（`introWho`：学級コードで 名乗った子＝「がっきゅう　<学級コード>　<番号>ばん」〈**氏名は 出さない**〉／体験＝「たいけんばん（きろくは のこらないよ）」／学級コードなし＝「おためし（きろくは この たんまつだけ）」／デモ＝「デモ」。kit の `getStudent`・`isTrial` と `isDemo` を 読むだけ・通信しない）。下の すみに「オープニングを もういちど」（動画が 出せる 環境だけ）。動画が 読めない・「動きを減らす」・データ節約は タイトルだけ。ホーム（CatWars）は タイトルの うしろで 先に 読みこむ。**ほかの e2e は `window.__cwSkipIntro = true`（`addInitScript`。`index.tsx`）で とばす**（毎回 出るので）。`node scripts/e2e/popvideo.mjs`（E1〜E8。写真は `docs/shots/title-*.png`）。

確かめ：`node scripts/e2e/ui2.mjs`（iPhone 390×844・360×740・iPad 1180×820。写真は `docs/shots/ui2-*.png`）・`npm run test:home`・`test:quick`。

## 12. スマホ縦・URL欄つきの 画面・はじめての あんない（2026-12-17）

先生の 要望：「スマホ縦で まだ 表示の 大きさ・配置に 不足感。**ボタンや 説明は なるべく 小さく、操作する 面を 大きく**。Chrome などで 開くと **URL欄が 画面を おしつぶす**。iPad 横でも URL欄は 画面の 中に あることが 多い」。

- **条件は 1つ**：`(orientation: portrait) and (max-width: 600px)`。`usePortraitPhone.ts` の `PORTRAIT_PHONE_QUERY`・`index.css` の `@media`・Tailwind の **`phone:`**（`tailwind.config.js` の プラグイン `addVariant('phone', …)`）が 同じ。**`screens` に raw で 足さない**（`min-[…]` `max-[…]` が 全部 消える）。iPad・横の 見た目は かえない。
- **高さは `dvh`**（URL欄・ホームバーを ふくめた 見える高さ）。`#root` は `100vh → 100svh → 100dvh`（古い ブラウザは 先の行が 生きる）。`h-[100dvh]` などの Tailwind の クラスは、`@supports not (height: 100dvh)` で `vh` に もどす（`index.css`）。下の 操作は `env(safe-area-inset-bottom)` の 余白つき。**`100vh`・`h-screen` を 新しく 書かない**（`npm run test:phone` が 見る）。
- **小さく する もの（`phone:`）**：`TitleBar`＝**1行**（52px・題は 16px・2行まで・副題は かくす・もどる は 矢印だけ）／`Button`＝md 44・lg 46・xl 48・hero 72（**44px の 下限は まもる**）／`TrialChip`・`GuideTour` の 顔（96→64）と 字（16→14）／ホーム＝2段の 上の帯（ロゴ＋「たいけん」「？」／数の 札）・「つぎに やること」68px・4つの ボタン 104px（アイコン 小さく）・数の 札 32px（`.cw-pill`）。
- **説明は たたむ**：`Notice` の **`fold`**＝スマホ縦だけ「せつめい ▾」の 1行（44px）に して おして ひらく（月の ちず・研究所・パトロール・なかまの基地・ほんばんテストの 説明・出題範囲）。くんれんじょうの 長い 説明は かくす（「？」に ある）。**ひらけない わけ・エラーの 文には 使わない**（いま 見ないと こまる）。
- **操作する 面を 大きく**：戦闘＝上の帯 50px・戦場は 画面の 5割いじょう（`compact`。§9）／陣地づくり＝ゾーンの **上下 1マスだけ**（左右は もともと）を 切りとって マスを 大きく（664px の 高さで 15px → 約25px）／出題範囲・出撃メンバー・ステージ＝下の 大きな ボタンは 48px で 画面の 中に 見える。
- **確かめ**：`node scripts/e2e/phone.mjs`（Chrome の URL欄を まねた 高さ：スマホ縦 **390×664・390×740**、iPad 横 **1180×740**。ホーム・ボタンの 中・図鑑・範囲・ステージ・出撃メンバー・陣地づくり・戦闘・くんれんじょう・ネコ部隊・月の ちず・研究所・パトロール・遠征・なかま・対戦で、**下の 操作が 画面の 中・はみ出し 0・12px 未満 0・44px 未満 0・ボタンの かさなり 0**。写真は `docs/shots/phone-*.png`・`ipad-urlbar-*.png`）。`npm run test:phone`（ソースの 点検）。

**はじめての あんない（`welcome`・案内役スケにゃん。§8）**：タイトルの GAME START → ホームの **その端末の はじめての 1回だけ** 自動（`index.tsx` の `useWelcomeGuide`。0.9秒 まって ホームが ならんでから）。9こま：①自己紹介 ②あらまし（問題を とくと ⚡・とかないと すすまない）③ストーリー（ガラクタから 生まれた ロボネコの ノラボットたい・ボスは 銀河の こうてい クロマント）④「つぎに やること」⑤〜⑧ 4つの ボタン（たたかう・そだてる・あつめる・なかま）を **1つずつ 光らせて 指す**（`data-guide` の `home-next`・`hub-fight|grow|collect|friend`）⑨「？」で もういちど。「とばす」（見おわりに する）・ホームの「？」（`<GuideHelp id="welcome" />`）で 何度でも。確かめ用の 近道（`__cwSkipIntro`）では 出さない。ほかの あんない（戦いかた など）とは 別の 画面で 出るので ぶつからない。確かめは `node scripts/e2e/tutorial.mjs`（写真 `docs/shots/tutorial-*.png`）。

## 13. 章の しかけ・ボスの スキルの 画面（2026-12-17）

仕様は `docs/REBUILD_SPEC.md` §15。部品は `components/game/FxParts.tsx` の 2つだけ。
- **`FxLayer`（戦場の 上）**：予告＝点線の わく（役目の色）＋アイコン＋ふくらんで 満ちる 内がわ（**点滅しない**）。つづく ぬま・どく・通せんぼ・あらしは うすい ぬり＋わく。マスは 40px。`data-testid="fx-warn-mark"`。色は トークンだけ（ネコに わるい＝危険・敵の 強化・あらし＝めずらしい・ワープ／加速タイル＝行動）。
- **知らせ**：予告の 文は 既存の 帯（`battle-notice`。スマホ縦は 戦場の 上の 細い帯1つ）に 出す。予告の あいだ（約2.4びょう）は ほかの 知らせで 上書きしない。**新しい 帯・ボタンを 足さない**（スマホ縦で かさなる）。
- **`FxBriefing`（作戦説明）**：「この たたかいの しかけ」＝アイコン＋名前＋「ステージ／ボスの スキル」の しるし＋短い 説明＋ヒント1行（ゴールド＝ごほうび色ではなく 成長の色）。文字 12px いじょう。アイコンは `ui/icons`（手描き）。絵文字を 使わない。
- 確かめ：`node scripts/e2e/gimmick.mjs`（iPad 横・スマホ縦。12px／44px 違反 0）。iPad 横の 見た目は かえない。

