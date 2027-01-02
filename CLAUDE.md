# CAT-WARS（battlemath04catwars）

小4算数のごほうびゲーム。基地をきずき、ネコ軍団で敵の基地をせめる。**問題を解くことがゲームを動かす**（解かないと進まない）。
学級ポータルに つないだ（CW-5a・CW-5b 2026-11-16：名乗り・おためし・SANMON と共通のスタミナ・サーバのかけら・専用の鍵 `catwars`・記録の送信・セーブのサーバ保存／CW-5c：体験版の項目・デモモード（0000・0））。**SOL の入口は SANMON タブ（閉じているあいだは 🔒）と体験の入口（PRISM で「体験に出す」にしたとき）**。
**サーバの SQL（PRISM `supabase/sql/2026-11-16-catwars-*.sql`）は 2026-11-16 に流しおわった。CAT-WARS は全学級で閉じて始まる。先生が PRISM の SANMON タブで開ける**（開けるまで 名乗った子は出撃できない）。くわしくは `docs/PORTAL.md`・`docs/CW5B_SERVER_PLAN.md`。

進み具合の正本は知識集 `onokomachi-master-DB` の `techspecs/catwars-rebuild-plan-and-status.md`。

## スタック
Vite 6 + React 19 + TypeScript + Tailwind 3 + Zustand 5。Next.js ではない。Firebase は使わない（2026-11-15 に外した）。

```bash
npm run dev
npm run check   # 型・ホームの 選びかた（test:home）・ダブルタップの 場所（test:quick）・学年パックの検査・戦闘の試験・収集・ポータル・遠征・なかま・対戦・案内役・くんれんじょう・通信の間かくの試験・個体・研究・伝説・パトロール・ビルド（終わる前に必ず）
npm run test:balance   # 全章の勝率（数値を変えたら流す）
npm run test:progress  # 進み方の計算（XP・値段を変えたら流す。数秒）
npm run test:expedition:balance  # 週がわりの遠征の 全部の戦場×ルール×レベル（遠征・sim の数値を変えたら流す。約30分）
npm run test:territory:balance  # 月の ちず：区画の 戦い・主の 勝率（区画・主・エリアの 数を 変えたら流す。約5分。RUNS=4。PART=region|boss で片方だけ）
npm run test:patrol:balance  # パトロールの 勝率（パトロールの 数・区画の 戦いの 数を 変えたら流す。約5分）
npm run test:28day  # 28日の 通し（仮定の 数の 見つもり。check には 入れない。数秒）
npm run test:versus:balance  # 同時対戦：コンピュータ4段の総あたり（対戦の数を変えたら流す。約70秒）
```

## 構成
- `catwars/components/ui/` … 共通の部品（Button・Panel・Card・TitleBar・StatPill など）・手描きアイコン（`ui/icons/`）・画面のトークン（`index.css` の `--cw-*`。Tailwind にも `cw-*` で登録。見た目は「スペース・ストリート・ポップ」＝ベタぬり＋太い輪郭＋かたい影）。**新しい画面は ここの部品とトークンだけを使う**（きまり・使い方・よい例わるい例は `docs/UI_STYLE.md`）
- `scripts/import-art.mjs` … 持ち主の絵（背景・しるし・カプセル）を 差しこみ口の 大きさに して 置く（使い方は `docs/UI_STYLE.md` 第7節）
- `scripts/import-pop-sprites.mjs` … 先生の ポップな 新しい絵（ネコ33体・宇宙人・敵・章のボス・案内役。白い背景の JPEG）を 320×320 の WebP に して `public/assets/sprites/pop/chars|enemies/`・`public/assets/guide/sukenyan-*.webp` に 置く（向きの 直しも ここ。**同じ名前で 上書きしない**＝`--force` なしは とばす）。読む所は `data/characters.ts`（`charSpriteByName`）・`data/enemySprites.ts`・`guide/guides.ts`。絵と名前の 表は `docs/ART_LIST.md`
- `index.tsx` … 入口（CAT-WARS だけ）
- `catwars/` … ゲーム本体。`sim/`（決定的な戦闘の計算）・`data/`（キャラ・章・マップ）・`store/`（Zustand）・`components/`
- `catwars/learn/gradePack.ts` … **学年パック**（単元 → 出せる問題）。ゲーム本体はここだけを見る。5年・6年はパックを足す
- `catwars/learn/AppRoundHost.tsx` … 単元アプリの解答画面を「白い紙」（`.app-paper`。`index.css`）の上に出す
- `apps/` … 単元アプリの問題の作り方と解答画面の写し（SANMON の `apps/` と同じもの）
- `docs/REBUILD_SPEC.md` … **作り直しの仕様（決めたこと・数値・合格条件）。実装の前に読む**
- `catwars/components/game/ProblemCards.tsx` … 問題カード（戦闘の主役の操作）と星の決め方
- `catwars/data/facilities.ts` … 基地の施設（持ちつづける・Lv1〜10・値段・その日に動かせる数）。`store/useBaseStore.ts` が持ち物
- `catwars/learn/chapterMastery.ts` … **章を ひらく 条件の 学習の部分**（2026-12-11。前の章クリア＋ひらいている 単元の 項目の 熟達 第2章10％〜第8章70％・90こ上限・一度 満たしたら 閉じなおさない `masteryMet`）。きまりは この1か所（`useCampaignStore.isUnlocked`・`StageSelectScreen` が 見る）。`docs/REBUILD_SPEC.md` §9・`npm run test:chapters`
- `catwars/learn/shards.ts` … かけら（レベルの上限＝20＋5×かけら）。入口は `unitShards` の1つ：名乗っているときは サーバ（kit の `sanmonShards`）、おためしは 端末の数え方（`store/useStudyStore.ts`）
- `catwars/components/army/FormationScreen.tsx` … 出撃の5枠（5枠の外の系統は sim の表に入らない＝出せない）
- `catwars/data/skills.ts` … スキル（8系統×3。かけら 2／4／8 で開く・いつも効く）。効き目のきまりは `sim/simulate.ts`（`applyHit` など）
- `catwars/portal/` … 学級ポータル（名乗り・おためし／デモのセーブの入れかえ・出撃の関門・スタミナ・記録の送信 `answerSync.ts`・セーブのサーバ保存 `saveSync.ts`・体験版の項目 `trialFeatures.ts`・デモ `demo.ts`）。`docs/PORTAL.md`。セーブの鍵は `portal/saveKeys.ts` だけに書く
- `catwars/collection/`・`store/useCollectionStore.ts` … 収集（図鑑・バッジ34・シール60のカプセル・称号・はた）。保存は `catwars-collection-v1` の1つ（`exportSave`/`importSave`）。画面は `components/collection/`。くわしくは 仕様 §3d、絵の表は `docs/ART_LIST.md`
- `public/assets/stickers|badges|flags/` … シール・バッジ（絵柄と メダルの台）・基地のはた の SVG（手書き）。**きまりは `docs/ART_STYLE.md`**（線・パレット・ダイカット）。**同じ名前で上書きしない**（新しい名前で足して `image` を書きかえる）
- `catwars/expedition/` … **週がわりの遠征**（CW-6a。週の番号だけから 戦場・敵・ルールが決まる。`docs/REBUILD_SPEC.md` §5a・`docs/PORTAL.md`）。自分の星は `store/useExpeditionStore.ts`、サーバは `portal/expeditionSync.ts`
- `catwars/friend/` … **なかまの 基地に いく**（CW-6b。同じ学級の なかまの 基地の 配置に CPU が守る形で 攻める。相手は番号も名前も出さず「なかまの 基地 A・B・C」。`docs/REBUILD_SPEC.md` §5b・`docs/PORTAL.md`）。自分の きょうの星は `store/useFriendStore.ts`、サーバは `portal/friendSync.ts`
- `catwars/versus/` … **同時対戦**（CW-6c。同じ学級の2人が その場で。**ラウンド制**＝とく → おく → みる〔左右を入れかえて2回〕×3。あいては「あいて」・勝ち負けは どこにも 残さない。名乗っていない子は コンピュータが あいて。`docs/REBUILD_SPEC.md` §5c・`docs/PORTAL.md`）。サーバは `portal/versusSync.ts`、合図は `net/broadcastLink.ts`
- `catwars/guide/` … **案内役「スケにゃん」のチュートリアル**（9画面＋はじめての あんない `welcome`〈タイトルの GAME START のあと はじめての1回・ホームの「？」〉。はじめて来たとき自動・「？」で何度でも・見たかどうかは端末にだけ `SAVE_KEYS.guide`）。`docs/REBUILD_SPEC.md` §7a・絵は `public/assets/guide/sukenyan-<顔>.webp`（読めなければ むかしの手書き SVG `sakunyan-<顔>.svg`）
- `catwars/training/`・`catwars/portal/training.ts`・`catwars/components/training/` … **くんれんじょう**（2026-12-10。単元アプリと同じ問題を CAT-WARS の中で解いて スタミナを ためる。SANMON の「スタミナ道場」と同じしくみ。`apps/_shims/progressStore` の `setDojoSink` で 記録を受ける）。`npm run test:training`・e2e `scripts/e2e/training.mjs`・`training-hints.mjs`。**区画の 条件・スタミナ・熟達の 「あと いくつ」の ヒントは `training/hints.ts` で 読むだけ（数・条件を ここで 決めない・新しい 通信を 足さない。docs/REBUILD_SPEC.md §8）**
- `catwars/territory/`・`store/useTerritoryStore.ts`・`components/territory/` … **月の ちず（15区画）**（2026-12-14。区画＝単元。ひらく条件は kit の `sanmonUnits` を `core.ts` で 読むだけ・区画の 戦い 3勝 → 主 → 制圧の旗。`setup.ts` が 戦いの 入力（難易度・敵）を 作る＝sim は さわらない。`docs/REBUILD_SPEC.md` §10・`npm run test:territory`・`test:territory:balance`・e2e `scripts/e2e/territory.mjs`）。くんれんじょうは 単元ごとに 3つの タブ（れんしゅう／ほんばんテスト／じつりょくの かいだん。おためし・体験は 端末の 台帳 `portal/townLedger.ts`）
- `catwars/individuals/`・`store/useIndividualStore.ts`・`components/individuals/` … **ネコの 個体と クセ**（2026-12-14 段階2。区画の 戦いに 勝つと 救出＝30％・5回めは かならず・30匹まで。クセ6しゅるい×Lv1〜4＝+5〜25％。`docs/REBUILD_SPEC.md` §11・`npm run test:individuals`・`test:individuals:balance`・e2e `scripts/e2e/individuals.mjs`）
- `catwars/research/`・`store/useResearchStore.ts`・`components/research/` … **研究所**（2026-12-15 段階3。区画を 制圧すると 研究が ひらく・その単元で まちがえずに 3問 × ちがう3日で かんせい（日本時間・戦い と くんれんじょうの れんしゅう だけが 数える）・新しい 施設 5＋改造 10。`docs/REBUILD_SPEC.md` §12・`npm run test:research`・`test:research:balance`・e2e `scripts/e2e/research.mjs`）
- `catwars/legends/`・`store/useLegendStore.ts`・`components/legends/` … **伝説の 宇宙ネコ（6体）**（2026-12-15 段階4。区画を ぜんぶ 制圧 → うわさ → 戦いで 15％ 出会う → げきたい3 → 試練 → 仲間（特別な 個体・出撃に 1匹まで・クセ +20%）。`docs/REBUILD_SPEC.md` §13・`npm run test:legends`・`test:legends:balance`・e2e `scripts/e2e/legends.mjs`）
- `catwars/patrol/`・`store/usePatrolStore.ts`・`utils/settlePatrol.ts`・`components/patrol/` … **パトロール**（2026-12-15 段階5。わすれかけ 3項目から 3問の ミニ戦・問題カード 3まい・出撃の関門を とおす・その日 1回の ごほうび。`docs/REBUILD_SPEC.md` §14・`npm run test:patrol`・`test:patrol:balance`・e2e `scripts/e2e/patrol.mjs`）。28日の 通しの 見つもりは `scripts/catwars28day.ts`（`npm run test:28day`）
- `catwars/data/gimmicks.ts`・`sim/stageFx.ts`・`components/game/FxParts.tsx`・`scripts/stageFxBalance.ts` … **章の しかけ・ボスの スキル**（2026-12-17。流星・ぬま・怪獣・あらし・ワープ・通せんぼ など。8章・章ボス・区画の主15人。データ→sim→画面。ゴリ押し／相性の 想定プレイヤーは `scripts/botSim.ts`。`docs/REBUILD_SPEC.md` §15・`docs/UI_STYLE.md` §13・`npm run test:fx:balance`・e2e `scripts/e2e/gimmick.mjs`）
- `catwars/portal/scope.ts` … **出題の範囲**（先生が SOL で閉じた単元・体験版に出していない単元は出さない。**読めないときは閉じる**。出撃のはじめに1回だけ読む。§7b）
- `catwars/portal/netPolicy.ts` … **通信の間かくのきまり**（ばらつき・指数バックオフ・`NET` の表。通信は ぜんぶ ここの数を使う。`docs/PORTAL.md`「通信の間かくのきまり」・`npm run test:net`）
- `docs/CATWARS_DESIGN.md` … 以前の設計の経緯（古い本体と一緒だったころのもの。経済・陣地の節は作り直しの対象）

## 必ず守ること
- **画面の見た目は トークンと部品だけで作る。** 色は役目の色（行動＝シアン・ごほうび＝ゴールド・成長＝ミント・めずらしい＝バイオレット・危険＝コーラル・ネコ＝オレンジ）、字は 6段（12・14・16・20・28・40px）で **12px 未満を使わない**、押せるものは **44×44px 以上**、文字は面の上で 4.5:1 以上（`text-white/40` や gray の直指定・16進の色・`text-[10px]` を足さない）。`docs/UI_STYLE.md`
- **問題は SOL の単元アプリと同じ問題・同じ答え方にする。** `apps/` は手で直さない。直すときは 単元アプリ → SANMON（`npm run sync-apps`）→ ここ（`node scripts/sync-apps-from-sanmon.mjs`）。
- **判定は1回目のまちがいで×**（SANMON と同じ）。まちがえても罰はなく、ヒントで最後まで解ける。
- **記録の名前は単元アプリの skill_id**（`PackRound.skillId`）。前に何かを足さない。
- **解かずに勝てる作りに戻さない。** 戦闘のエナジーは自動ではたまらない（`energyPerSec: 0`）。問題カードを解いて手に入れる。
  数値を変えたら `npm run test:balance`（解かない想定プレイヤーが全章で0%・ふつうが勝つまでに解く問題が平均18問以下、でないと exit 1。全章で約10分かかるので `RUNS=12` や `CH=3` でしぼれる）。
  戦闘・敵・難易度の段・脅威レベル・育ち方・施設のレベル・スキル・カードのまいすうの数値を変えたら **3段とも測る**：`npm run test:balance:all`（3段＋脅威＋正確さ。RUNS=24）。
  XP・💠の値段・報酬を変えたら `npm run test:progress`。
- **速さを報酬にしない。** 星と報酬は「まちがえずに解けたか」で決める。げきむず は カードの まいすう（`TIER_CARD_LIMIT`）で 正確さが効く（まちがいを責める文は出さない）。
- **スキルは `data/skills.ts`（数値）と `sim/simulate.ts`（きまり）の2か所。** sim には試合開始時に開いているスキルを焼きこむ（sim の中でストアを読まない）。変えたら `npm run test:sim` と `test:balance:all`。
- **章の もんだいは 単元を えらばせない（章の 出撃に 範囲えらびは 出ない。同時対戦・なかま・遠征は 今までどおり）。出る 単元は「月の ちずで ひらいた 区画 ∩ 出題の範囲」だけ（`territory/chapterRegions.ts`・`core.ts` の `chapterRegionView`。読めないときは 閉じる）・まだ 熟達して いない 項目を 少し 出やすく（`learn/weakFirst.ts` の `UNMASTERED_WEIGHT` の1か所）。章を ひらく 条件には 区画の 数も 入る（`chapterMastery.ts` の `REGIONS_FOR_CHAPTER`。先生が 閉じた 単元の ぶんは 上限を へらす・一度 ひらいた 章は 閉じなおさない）。`chapterRegions.ts` を `useCampaignStore` から import しない（循環。provider で つなぐ）。棒人間の 敵は 出さない（`data/enemySprites.ts` の 既存の 絵＋filter）。** `docs/REBUILD_SPEC.md` §9b・`npm run test:chapters`・e2e `scripts/e2e/chapter-auto.mjs`。
- **章の開放の 学習の条件は `learn/chapterMastery.ts` の 1か所。** 数（`MASTERY_RATIO_*`・`MASTERY_ITEMS_CAP`）を変えたら `npm run test:chapters:balance` と `test:progress`。数えるのは ひらいている 単元だけ・読めないときは 閉じる・一度 ひらいた章は 閉じなおさない・新しい通信は 足さない（`docs/REBUILD_SPEC.md` §9）。
- **しかけ・ボスの スキルは データ（`data/gimmicks.ts`）と 実行（`sim/stageFx.ts`）の 2か所。章（キャンペーン）と 区画の 主の 戦いだけに かける（遠征・伝説・パトロール・なかま・同時対戦には かけない＝`buildSimConfig` の `stageFx`・対戦は 捨てる）。予告は 2びょう いじょう（`FX_MIN_WARN_MS`）・しかけで たおした 敵は ⚡ を 出さない（エナジーは 問題カードだけ）・乱数は `fx.rngState`（`Math.random` なし）・予告は 既存の 帯に 出す（新しい 帯を 足さない）。章の 手ごわさの 倍率 `STAGE_PRESSURE` は キャンペーンの 章だけ（`tierDifficulty` に かけない）。** 章ボスは HP（敵の 基地の 合計）が 半分で 2だんめに 変身（`phase2`・`CHAPTER_BOSS_PHASE2_FX`・変身から 2びょう いじょう あと・予告は 後半ほど みじかい）。第5〜8章の ふつうには カードの 上限（`TIER_CARD_LIMIT.normal`）。数を 変えたら `npm run test:fx:balance`（第4章 ゴリ押し 約30%・相性 約80%／**第5〜8章 相性 80・72・63・55%（±8）・ゴリ押し 第5章 20%・第6章から 5% いか**・とかない 0%・第1〜3章の ふつうは ±5）と `test:balance:all`・`test:territory:balance`・`test:progress`。
- **電撃トラップの くりかえし（もぐる → じゅうでん → とびだす）は 子どもの がわだけ（敵・なかまの 基地は そのまま）。数は `data/trapCycle.ts` の 1か所・`SimConfig.trapCycle` で わたす。** 数を 変えたら `npm run test:sim` と `npx tsx scripts/trapBalance.ts`。`docs/REBUILD_SPEC.md` §16。
- **放置で増える収入を作らない。** 施設は持ちつづけるが、その日に動かすには その日の学習が要る（`activeFacilityLimit`）。
- **スマホ縦（`(orientation: portrait) and (max-width: 600px)`）の戦闘画面は `BattleScene` の `compact` で 並べかえる**（戦場を 画面の半分に・問題カードは 戦場の 下に よこ1列（`ProblemCards` の `strip`）・下の操作は 3つの タブ・知らせは 戦場の 上の 細い帯1つ・たいきゃくは 上の すみ＋確認）。**iPad・横の 見た目は 変えない。** 新しい ボタン・知らせを 足すときは かさならない場所に（`docs/UI_STYLE.md` §9・`node scripts/e2e/portrait.mjs`）。
- **スマホ縦の 見た目は Tailwind の `phone:`（`index.css` と 同じ条件）だけで かえる（`screens` に raw で 足さない）・高さは `dvh`（`100vh`・`h-screen` を 書かない。URL欄で 下の 操作が かくれる）・小さくしても 12px／44px の 下限は まもる・長い 説明は `Notice fold` で たたむ**（`docs/UI_STYLE.md` §12・`npm run test:phone`・`node scripts/e2e/phone.mjs`＝URL欄つきの 高さ 390×664／390×740／iPad 1180×740）。
- **ネコを出せる場所は「コアと キャンプの まわり（半径 `DEPLOY_REACH`）の中で、かつ自陣ゾーンの中」だけ。判定は `sim/simulate.ts` の `inDeployReach` の1か所**（画面・対戦の `placeableCells`・想定プレイヤー・sim が同じ関数。ゾーンだけで判定する道を作らない）。数を変えたら `test:balance:all`・`test:versus`・`test:versus:balance`・`test:expedition:balance`。「べつの もんだい」の敵は sim の `PENALTY_SPAWN`（決定的・たおしても ⚡ なし・対戦は ⚡ が20%へる）。§7
- 戦闘の計算（`catwars/sim/`）は決定的に保つ（乱数は `sim/rng.ts`。`Math.random` を使わない）。対戦を作り直すときに要る。
- 他社ゲームの固有名（タウンホール・エリクサー・バーバリアンなど）を新しく足さない。残っているものは独自の名前に置きかえる。
- **収集（バッジ・シールコイン）は学習の量と質だけで手に入る。** 速さ・勝ち負けの数・ログイン時間・放置・💠・お金 を条件や通貨にしない。カプセルは 確率を出す・10回で天井・そろえても ごほうびなし。数を変えたら `npm run test:collection` と `npm run test:progress`（エンジョイ勢が毎日1つ・28日で シール4〜6割、トップ層が28日で8割未満）。
- **戦闘は かならず 出撃の関門（`portal/usePortal.ts` の `startSortie`＝`portal/gate.ts`）を通して始める。** 関門を通らずに 戦闘の画面を出す道を作らない（`CatWars.tsx` の `battleTicket`）。
- **スタミナの数・かけら・モードの開け閉めは サーバと kit が決める。** CAT-WARS で 数を決めない（送った数は サーバが決めなおす。1回の数は kit の `sanmonBattleCost`）。おためし・体験版・デモは 記録もセーブも 送らない（名乗らない）。デモの中身（全章・かけら8・💠・Lv）は デモのセーブにだけ入れる。
- **モードの鍵は 全体の `catwars`（はじめ閉じている）＋1つずつの `cw_*`。きまりは `portal/modes.ts` の 1か所**（新しい入口は 🔒 と `startSortie` の `mode` を 通す・名乗っていない子は 閉じない・遊んでいる とちゅうで その鍵が閉じたら ホームへ。`docs/PORTAL.md`・`scripts/e2e/modes.mjs`）。
- **【戦闘の問題の】記録は app_id `catwars`・skill_id は 単元アプリのまま・カタログ `catwars`（kit）に無い項目は送らない・detail を付けない**（単元アプリの app_id で送ると スタミナが たまって「戦闘→スタミナ→戦闘」の輪になる。detail は 本番テストに まちがわれる）。1問ごとに 通信しない（`answerSync.ts`）。
- **くんれんじょう（訓練場。ホームの「くんれんじょう」）の記録は 逆に 単元アプリの app_id で送る**（SANMON のスタミナ道場と同じ。`portal/training.ts`・kit の `createSyncedStorage`。町・共通スタミナが たまる）。**戦闘の問題の道（`catwars`・`answerSync.ts`）と まぜない**：訓練場の記録を `catwars` で送らない・戦闘の記録を 単元アプリの app_id で送らない。名乗っていない（おためし・体験版）は 端末だけ（通信 0件）・デモは 使えない。スタミナの数・1日の上限は サーバが決める。`docs/REBUILD_SPEC.md` §8・`docs/PORTAL.md`。
- **月の ちずの 区画を ひらく 条件は kit の `sanmonUnits` を `territory/core.ts` で 読むだけ。CAT-WARS で 数を 決めない・いちど ひらいた 区画は 閉じなおさない（先生が 閉じたときだけ 閉じる）・読めないときは 閉じる。** 区画の 戦いは 出撃の 関門（`startSortie`）を 通し、問題は その区画の 単元だけ。sim は さわらず 入力（`territory/setup.ts`）だけ 作る。数を 変えたら `npm run test:territory:balance`（区画 75〜90%・主 55〜75%・とかない 0%）と `test:progress`。
- **くんれんじょうの 3つの タブ（れんしゅう・ほんばんテスト・じつりょくの かいだん）の 記録は 単元アプリの app_id（戦闘の `catwars` と まぜない）。おためし・体験は 端末の 台帳だけ（通信 0件）・デモは 使えない・ほんばんテスト／階段の 入口で `forceSolo()`。** `apps/` への 足しものは `scripts/sync-apps-from-sanmon.mjs` の `LOCAL_ONLY` に 書く（上書き・消されないように）。
- **個体の 強さは 試合の 前に 性能表（`unitStats.P1`）へ かけるだけ（`individuals/apply.ts`）。sim は 個体・ストアを 読まない・対戦（versus）には 使わない。** 救出は「勝ち＋まちがえずに 1問いじょう」のときだけ・確率 30％と 天井（はずれ 4回→5回めは かならず）・クセの 確率・30匹を 画面に 出す・乱数は `DetRNG`（`Math.random` なし）・速さ／勝ちの数／順位を 条件にしない・クセの 上限は +25％（5枠 Lv4 でも「とかない」0％。数を変えたら `npm run test:individuals` と `test:individuals:balance`）。セーブは 1匹 約18バイト・bundle 7KB めやすの 中（`test:individuals` で 見る）。
- **研究の 効きめは 試合の 前に 入力（`research/apply.ts`）へ かけるだけ。sim は 研究・ストアを 読まない・同時対戦には かけない。研究は 学習だけ で すすむ（まちがえずに 3問 × ちがう 3日・日本時間・💠／待つ／放置では すすまない・新しい 通信は 足さない）。** 数を かえたら `npm run test:research` と `test:research:balance`（研究ぜんぶ でも「とかない」0%・「ふつう」は 研究なしの 8割いか へらない）・`test:territory:balance`・`test:progress`。
- **伝説の 宇宙ネコは 出会うまで 名前・すがた・絵の URL・作戦を 画面にも DOM にも 読みこみにも 出さない（かげだけ。絵は `LegendArt` が `isMet` の あとだけ）。** 出会いの 抽選は 出撃の 関門を とおした あとの `DetRNG`（`Math.random` なし）・げきたい戦／試練は「勝ち＋まちがえずに 1問いじょう」だけ 数える・戦いの 強さは 入力（`legends/setup.ts`）と 試合の 前の 性能表（`legends/apply.ts`）だけ＝sim は さわらない・クセは +20% 固定（個体の 上限 +25% を こえない）・新しい 通信は 足さない・出撃に 1匹まで。数を変えたら `npm run test:legends:balance`（げきたい 60〜80%・試練 45〜65%・とかない 0%）と `test:progress`。
- **パトロールは わすれかけ（`portal/due.ts`）の 出題の 範囲の 中だけを まわる・わすれかけ 0 は 戦わせない（「きょうは パトロール なし。くんれんじょうへ」）・読めなくて 覚えも 無いときは 閉じる。** 戦いは 出撃の 関門（`startSortie`）を とおし、記録は 戦闘の 道（app_id `catwars`・`answerSync.ts`）の まま（新しい 通信を 足さない）。強さは 入力（`patrol/setup.ts`）だけ・sim は さわらない。ごほうびは「勝ち＋まちがえずに 1問いじょう」で **その日 1回だけ**（日本時間。💠 少し＋研究の 数 +1）・速さ／勝ちの 数は 条件に しない・セーブは `{l}` だけ（もらうまで `{}`。回数は 持たない。bundle 7KB めやすに ほとんど 余りが 無い）。数を 変えたら `npm run test:patrol:balance`（「ふつう」75〜90%・「とかない」0%）と `test:territory:balance`（パトロールは 区画の 戦いの 数に のる）・`test:progress`。
- **開け閉めの読み取りは「読めないときは閉じる」・通信は `portal/netPolicy.ts` の間かく（ばらつき・指数バックオフ）を通す**（2026-12-10。kit 0.38〜の openCache）。名乗っている子は きょう読めた覚え、無ければ 出撃・くんれんじょうを止めて「つうしんが うまく いかないよ」（`UnitScope.unavailable`・`_unavailable`。自動でやりなおす）。「読めなければ 全部／開く」に戻さない。失敗をすぐ送り直さない・同じセーブ／記録を毎回送らない・固定の `setInterval` を足さない・対戦ロビーの読みなおしを 10秒より ふやさない（35人がいっせいにやり直して 全通信が 504 になった）。`docs/PORTAL.md`・`npm run test:net`。
- **サーバに送るセーブ（`saveBundle.ts`）は 圧縮して（`portal/saveCodec.ts`。gzip＋base64の `{v:2, game, ver, at}`。古い形も 読む・`CompressionStream` が 無ければ 古い形）送る形で めやす 7KB・圧縮の前は 24KB**（2026-12-15。いちばん大きい想定で 18KB→6.8KB。`npm run test:portal` の [8]・[8b]・[14]）。使わない記録をストアに ためない（`partialize`・`progress.mastery` を消した）。
- **いちど ひらいた 区画は 閉じなおさない：3つの ゲームで 1つの 一覧**（kit の `loadOpenedTowns`／`markOpenedTowns`＝サーバの `sanmon_town_open`・`portal/openedTowns.ts`）。区画は「端末で ひらいた」「一覧に ある」「4つの条件」の どれかで 開く。**先生が 閉じた 単元は これまでどおり 閉じる（先に見る）**・読めないときは 端末の 覚え→無ければ 4つの 条件・名乗っていない子は 通信 0件（`docs/PORTAL.md`・`npm run test:territory` の [2b]）。
- **出撃の スタミナの 町は「その戦いで 出る 単元 ∩ 出題の範囲」から えらぶ（`portal/stamina.ts`。章・遠征・なかま・対戦＝範囲ぜんぶ＝どの町でも／区画・パトロール・伝説＝その単元だけ。`startSortie(formation, { units })`）。出撃メンバーの系統（`FAMILY_UNITS`）で 町を えらばない・範囲の外の 町を 案内しない**（`docs/PORTAL.md`・`npm run test:portal`・e2e `scripts/e2e/stamina.mjs`）。
- **おためし・体験（学級コードなし）の スタミナは 端末の中だけ**（`portal/trialStamina.ts`・`training/staminaCore.ts`。くんれんじょうの ノーミスの正解で たまり、出撃の関門で へる。デモは 使わない・通信 0件）。数は kit の `SANMON_TRIAL_RULES`（ここで 数を 決めない）。`npm run test:portal`・`docs/PORTAL.md`。
- **週がわりの遠征のルールは 試合の前に 入力（難易度・敵の基地・ネコの性能表）を変えるだけ**（`expedition/rules.ts`）。sim の中で ルールを見ない。ルール・遠征の数を変えたら `npm run test:expedition:balance`（「とかない」0%・「ふつう」85%いじょう）。
  遠征の星は 名乗っている子の「まちがえずに 1問いじょう といた戦い」だけ サーバへ。**ほかの子の星・順位は 画面に出さない**（サーバも返さない）。週は サーバの時計（日本時間の月曜 0:00）。
- **なかまの 基地では 子どもの 番号・名前を 出さない・送らない・読まない。攻めた記録・勝ち負けの数を サーバに 残さない・相手に 見せない**（`friend/`・`portal/friendSync.ts`。名乗っていない子は 送らず みほんの基地）。相手の 強さは 手持ちに 合わせ 上限・下限を つける（`friend/friendAttack.ts`）。数を変えたら `npm run test:friend:balance`。
- **同時対戦では 勝ち負けで 💠・XP・コイン・星を 動かさない・勝ち負けの数／順位／あいての番号・名前を サーバにも 端末にも 残さない・出さない**（ごほうびは まちがえずに とけた 問題の `grantStudyReward` だけ。`versus/`・`portal/versusSync.ts`）。2人の計算は 同じ入力（おきかた）から 同じ結果にし（`sim/` は さわらない）、数を変えたら `npm run test:versus` と `test:versus:balance`。
- **`vercel.json` の `/assets/([^/]+)`（直下＝ビルドが作る版つきの名前）だけ 1年 immutable。`public/assets/` の絵・音（`/assets/<フォルダ>/…`）は 1日＋stale-while-revalidate**（版の入らない名前なので 1年にしない。絵は 同じ名前で上書きせず 新しい名前で足す）。
- **ホームに要らない画面は `lazyScreen`（`components/lazyScreen.tsx`）で遅れ読みこみ**（戦闘・基地・収集・遠征・なかま・対戦・くんれんじょう）。ホームに出す小さな カードは `components/home/HomeCards.tsx` に置き、画面（重い部品）を 静的に import しない。問題の部品は `loadUnits()`（`apps/registryLoaders.ts` の動的 import）だけで読む。
- **問題の部品は 単元ごとに `loadUnits`（`learn/gradePack.ts`）で 読む（画面で `apps/registry` を 読まない・数えるだけの 画面は 読まない）。`sanmon_spend` は 10秒で 打ち切り、eventId は そのまま・遅れた 返事は 使わない**（`docs/PORTAL.md`「出撃の関門」「出撃まで サクサクに」・`npm run test:load`）。
- **わすれかけ（kit の `useDueSkills`）は `CatWars.tsx` の 1か所で 読み `portal/due.ts` に 置く。「読めたか」は `at > 0` で 決める（`ok` だけで 決めない）・出題の 範囲の 中だけ・記録の 道は かえない**（`docs/PORTAL.md`・`npm run test:due`）。
- **動画は 差しこみ口（`ui/PopVideo`・`ui/media.ts`）だけで 出す。`public/` に 動画を 入れない・無くても 動く（読めなければ 何も 出さない・「動きを減らす」「データ節約」では 出さない）・動画を 待たせて 先に すすめない作りに しない**（とばす 44px・最長3秒）。`docs/UI_STYLE.md` §10・`node scripts/e2e/popvideo.mjs`。
- **ホームは「つぎに やること」1まい＋4つの 大きな ボタン（たたかう・そだてる・あつめる・なかま。`home/HomeGroups.tsx`）。新しい 入口は どれかの 中に 入れる**（ホームに カードを ならべない）。体験の しるしは TitleBar の「たいけん」（`ui/TrialChip`）で、kit の 下の 帯（`.lak-trial-banner`）は CSS で かくしてある。**同じ ネコの ボタンを 2回 押すと 前の まん中に 出る（`utils/quickDeploy.ts`。出せる ますの 判定は `inDeployReach` の 1か所）**。起動は オープニング（**毎回**・`opening2`・とばせる・最長22秒）→ タイトル（**自動で すすまない**。絵の かわりに ループ動画 `title-loop`（出ないときは 絵）。大きな「GAME START」か Enter でホーム・「だれで あそぶか」の札＝番号か たいけん／おためし／デモ・「オープニングを もういちど」。`intro/Intro.tsx`）→ ホーム。ほかの e2e は `window.__cwSkipIntro = true` で とばす。`docs/UI_STYLE.md` §11・`node scripts/e2e/ui2.mjs`。
- `window.confirm()` / `alert()` を使わない（iPad で出ないことがある）。
- 子どもの氏名は扱わない。APIキー・トークン・パスワードはファイルにも知識集にも書かない。
- **絵の大きさ・ボスネコの条件・負けたあとのヒントは それぞれ 1か所（`utils/drawSize.ts`・`collection/rareUnlock.ts`・`utils/lossHint.ts`）。大きさは 表示だけ（sim・当たりは かえない・大きい絵は pointer-events なし）。ボスネコは もう持っている子から 取りあげない。** `docs/REBUILD_SPEC.md` §17・`npm run test:size`・`test:rare`・`test:hint`。
- **強化の 値段は `sim/simulate.ts` の `rankUpCost` の 1か所（画面で 計算しない）・じゅもんは 唱えた がわだけ・強化の 上がり幅 `RANK_UP_STEP`（7%）や 飛行の まち時間を 上げたら `npm run test:fx:balance`（遠＋強2 が 相性の 目標を こえない）。** `docs/REBUILD_SPEC.md` §18。

## 動作確認（Playwright）
`npm run build && npx vite preview --port 4173 --host 127.0.0.1` → `http://127.0.0.1:4173/`（localhost ではなく 127.0.0.1）。
ボタンに動きつづける演出があるので、クリックは `{ force: true }`。

<!-- platform:begin（learning-app-kit が配る。手で書きかえない。直すときは kit の platform/CLAUDE.common.md） -->
## 学級ポータル共通のルール（learning-app-kit が配る。ここは手で書きかえない）

このリポジトリは、複数のアプリがつながった1つの仕組み（学級ポータル）の一部です。
1つのアプリだけを見て直すと、ほかのアプリ・先生用画面（PRISM）・データベースとずれます。

- **構成**: `learning-app-kit`（共通部品・記録の送信・カタログ・実力の階段）／単元アプリ（算数・国語）／
  `class-portal-teacher`（PRISM・先生用）／`class-portal-kids`（子ども用ハブ）／Supabase `gakkyu-portal`／
  `onokomachi-master-DB`（知識集）。
- **始めと終わり**: 作業の前に kb スキルで関係する知見を引く。直したこと・分かったことは最後に kb save で残す。
- **作業の分けかた**: 計画・点検・判断・PR とマージは Opus、実装は Sonnet（effort high）のサブエージェント、読むだけの調査・要約・機械的な作業は Haiku に分ける（kb の `decisions/three-model-orchestration-opus-sonnet-haiku.md`）。
- **共通ファイルは、このリポジトリで直さない。** どれが共通ファイルかは `npm run platform` が教える。
  直すときは learning-app-kit の `platform/families/<種類>/files/` を直して kit の版を上げ、
  各アプリで kit を上げてから `npx learning-app-kit-platform fix` で配る（1つのアプリだけ直すと、直しが届かない）。
- **記録の名前（skillId）はカタログの skill_id と同じ文字列にする。** レベルIDがすでに `compare-basic` なら、
  前に何かを足さない。問題・レベルを足したり名前を変えたりしたら、カタログを作り直して kit に入れる（portal-connect スキル）。
- **送る記録の形・データベースの表・PRISM の画面に関わる変更**は、関係するリポジトリを全部つないだセッションで行う。
  単体のセッションで気づいたら、直さずに PR とユーザーへの報告に「全体セッションで直すこと」として書く。
- **1人ぶんの記録（`learning_event`）を毎回ぜんぶ読む作りにしない。** 集計ずみの表（`learning_daily`・`skill_state` など）か、保存した結果を読む。
  サーバの関数・view・アプリを足したら、1人ぶんを読む量を測る（portal-connect スキルの Step 5）。読みすぎるとメモリ不足で全アプリが止まる（kb の `bugs/supabase-free-tier-memory-thrash-scattered-rows.md`）。
- **読む・送る・計算する量を、使う人と場面で段に分ける。** 子どもの画面は軽い値（スタミナ・回数）だけ、くわしい中身は先生の画面だけが読む。
  対戦・部屋づくりなど授業中に集中する操作で、セーブを丸ごと送らない・サーバで読まない（要る数項目だけ渡す）。
  重い計算は変わった子だけ・間をあけ、見る人が来たときにその場で直す。子どもの操作は通信の返事を待たせない（kb の `patterns/tiered-reads-light-for-kids-deep-for-teacher.md`）。
- **学習の記録は kit が約30秒ごとにまとめて送る。** 3秒に戻さない。答えた直後にサーバの値を読む・使う所（スタミナ・きょうの分・出撃）を足すときは、
  先に `flushPendingSync()` を待つ。解く画面を閉じたときも呼ぶ（kb の `patterns/portal-traffic-saving-map-kit-rules.md`）。
- **kit はコミットのSHAで固定している。** 上げるときは `npx learning-app-kit-platform update` → `npm run check`。
- **新しいアプリは、作りはじめに `npx learning-app-kit-platform init <種類>`**（math / kokugo / portal / standalone）。
  CLAUDE.md・共通ファイル・CI・build 前の点検がそろう。そのあと CLAUDE.md の上の段にアプリだけのことを書く。
- 子どもの氏名は扱わない（出席番号だけ）。APIキー・トークン・パスワードはファイルにも知識集にも書かない。
- **終わる前に `npm run check` を通す**（このルールの点検 `npm run platform` も入っている）。
- PR の本文に「ほかのアプリ・PRISM・データベースへの影響」を1行書く（無ければ「なし」）。
- 毎週月曜の朝、各アプリの CI が kit を最新に上げ、`npm run check` が通れば main に自動で反映する（Vercel が本番に出す。持ち主の操作は要らない）。
  失敗のメールが来たら（kit の変更でアプリが通らない／CI の設定が変わる更新）、全体セッションで直す。
  kit の変更は、全アプリに月曜の朝いっせいに届く。kit の PR では「ほかのアプリへの影響」を必ず書く。
- Vercel の build の前にもこの点検が走る（`prebuild`）。ずれたままでは本番に出ない。
<!-- platform:end -->
