# 学級ポータルとのつながり（CW-5a・CW-5b・2026-11-16〜）

CAT-WARS は 学級ポータル（Supabase `gakkyu-portal`）につないだ。
- CW-5a：端末の側（名乗り・おためし・SANMON と共通のスタミナ・サーバのかけら）。
- CW-5b 第1段（kit 0.36.0・PRISM の SQL `supabase/sql/2026-11-16-catwars-*.sql`）と 第2段（この CAT-WARS）：専用の鍵 `catwars`・記録の送信・セーブのサーバ保存。
  **サーバの SQL は 2026-11-16 に流しおわった。CAT-WARS は全学級で閉じて始まる。先生が PRISM の SANMON タブで開ける**（開けるまで 名乗った子は「先生が まだ ひらいていないよ」で出撃できない。おためしは あそべる）。
計画と戻し方は `docs/CW5B_SERVER_PLAN.md`。

## つなぎ方
- 環境変数は SANMON と同じ名前：`VITE_SUPABASE_URL`／`VITE_SUPABASE_PUBLISHABLE_KEY`（publishable キーだけ。値は Vercel の環境変数だけに置く）。
  **値が無いビルドは「つないでいない」**：名乗りの画面も スタミナも出ず、今までどおり 全部あそべる（`portal/config.ts` の `isPortalConfigured`）。
- **本番の Vercel に入れる手順**（持ち主 または 点検の担当）：1. Vercel の CAT-WARS のプロジェクト → Settings → Environment Variables に、SANMON のプロジェクトと同じ2つ（`VITE_SUPABASE_URL`・`VITE_SUPABASE_PUBLISHABLE_KEY`）を Production（と Preview）で入れる。
  2. Vite はビルドのときに値を埋めこむので、入れたあと 再デプロイ（Redeploy）する。3. 本番で 名乗りの画面が出ることを確かめる（出なければ 値が入っていない）。値は ファイル・知識集・チャットに書かない。
- 置き場所：`catwars/portal/`
  - `config.ts` … つなぎ先・モードの鍵（`CATWARS_MODE_KEY = 'catwars'`）・reason の前の部分（`CATWARS_SPEND_REASON`）
  - `saveKeys.ts` … セーブ（persist）の鍵の一覧。**ストアの鍵は ここだけに書く**。ストアでない鍵（送れていない記録 `outbox`）は `NON_STORE_KEYS` にも
  - `saveProfile.ts` … 学級／おためし の セーブの入れかえ（`index.tsx` で いちばん先に読む）
  - `stamina.ts` … 町のえらび方・出撃の前に出す スタミナのようす（純粋な関数。1回の数は kit の `sanmonBattleCost`）
  - `gate.ts` … 出撃の関門（`createSortieGate` → `startBattle`）・閉じているときの文（`lockMessage`・`closedWhilePlayingMessage`）
  - `usePortal.ts` … 名乗り・スタミナ・モード・サーバのかけら の いまのようす（zustand）・`startSortie`・記録とセーブを いつ送るか（`usePortalLifecycle`・`afterBattle`）
  - `outbox.ts`・`answerSync.ts` … 1問の記録を 端末に のこして まとめて送る（CW-5b）
  - `saveSync.ts` … セーブを サーバ（`catwars_save`）に しまう・取りこむ（CW-5b）。同じ中身は 送らない（目印 `saveHash`）
  - `PortalCard.tsx` … ホームの「がっきゅうコード」とスタミナ、陣地づくりの「出撃！」の上のスタミナ
  - `saveBundle.ts` … セーブを1つの JSON に まとめる・もどす・大きさを測る（`saveSync.ts` が送る）
  - `PortalGate.tsx` … kit の JoinGate の つつみ（名乗った子に SOLO/DUO を出さない。下の「名乗り」）
- 名乗り：kit の `JoinGate`（学級コード＋出席番号。はじめの1回）と、SOL からの `#c=&n=`（`adoptStudentFromUrl`）。氏名は扱わない。
  右下の入口（chip）は出さない（戦闘の下のバーに重なる）。あとから名乗る入口は ホームの「がっきゅうコード」（kit の `JoinSettingsRow`）。
- **SOLO/DUO（kit の PlayModeGate）は出さない**（2026-11-16。`PortalGate.tsx`）：CAT-WARS は ごほうびのゲームで ふたりで学ぶ記録を 想定していない・右下のボタンが 陣地づくりの「出撃！」と 戦闘の下のバーに重なる。
  CW-5c から kit 0.37.0 の `JoinGate` の `playMode={false}` で出さない（前は 名乗っているとき JoinGate の かわりに `AppAccessGate` だけを出す つつみ だった）。
  名乗り・ログイン必須・体験版・単元の鍵・デモ（`allowWithout={isDemo}`）の動きは JoinGate のまま。記録は SOLO（前に DUO を選んでいた端末は 開いたときに kit の `forceSolo` で閉じる）。

## おためし・体験版（SANMON と同じ）
- 名乗っていない＝**おためし**：全部あそべる。**スタミナは 端末の中だけで 数える**（くんれんじょうで ためて 出撃で つかう。下の「おためし・体験版の スタミナ」。2026-12-15〜）。記録・セーブはサーバに送らない。
- **セーブは学級と別**（`saveProfile.ts`）：`SAVE_KEYS` の鍵 ぜんぶ を、学級コードを入れた・消したときに入れかえて 読みなおす。
  しまう先は `catwars_profile_class`／`catwars_profile_trial`、いまの側は `catwars_active_profile`。kit の鍵（`lak_*`）は入れかえない。
  おためしの進み具合は 学級に引きつがない。**CW-5a より前から あそんでいた端末の中身は「おためし」の側**になる（はじめて動いたとき 名乗っていないので）。
- **体験版**（SOL の `#trial`。kit の `isTrial()`）：おためしと同じ。**学級コードで 名乗った端末では 体験にならない**（kit 0.38〜〔2026-12-10〕：`isTrial()` は `lak_student_v1` が あれば false。体験の URL から 名乗りを やりなおして 鍵・記録の送信を 回避させないため）。
  名乗りのある端末で体験のリンクを 開いても、CAT-WARS は **ふつうの名乗りのまま** 動く（学級のセーブ・鍵・記録の送信 そのまま。止めた ことを 出すのは SOL の体験の入口だけ）。
  CAT-WARS の `trialOnClassDevice`（前の「あそばせない」）は kit が 体験にしないので 通らなくなった（デモの端末の `trialOnDemoDevice` は いままでどおり）。
- PRISM の「ログイン必須」を入れると、おためしは使えない（kit の JoinGate）。デモモードは入れる（`allowWithout={isDemo}`）。
- **体験版で 先生が閉じられる項目**（CW-5c。`portal/trialFeatures.ts`。キーは kit 0.37.0 の `TRIAL_FEATURE_SETS.catwars` と同じ）：
  `sortie`＝出撃（範囲・ステージ・メンバー・陣地づくり・戦闘）／`army`＝ネコ部隊・なかまを よぶ・出撃バフ／`collection`＝あつめる。はじめは全部 使える（PRISM の管理タブで「体験に出す」と項目を決める）。
  閉じた項目は ホームのボタンが「🔒 たいけんばんでは つかえないよ」、押すと kit の `TrialLock`。ボタン以外の道でも その画面には入れない（`CatWars.tsx` の `viewKey`）。
  ホームの左上に「たいけんばん」の しるし（下の kit のしるしで「おわる」）。陣地づくりの 施設の買い物は 出撃の中なので `sortie` に入る。

## デモモード（0000・0。CW-5c・2026-11-16）
- 入り方は SANMON と同じ：ホームの「がっきゅうコード」（kit の `JoinSettingsRow`）か、ログイン必須の入力画面で 学級コード「0000」・番号「0」→ 先生のパスワード（サーバの `verify_demo`）。
- 名乗らない（入るとき 名乗りを消す）→ 記録もセーブも送らない・スタミナを使わない・モードの鍵・平日モード・番号ごとの停止を見ない。
- セーブは3つ目の `demo`（`catwars_profile_demo`。学級・おためしと まざらない）。しるしは `catwars_demo_v1`（`portal/demoMode.ts`）。
- 画面の左上に小さく「DEMO」（「← もどる」に重ならないよう文字は短く。押せない）。ホームの「デモを おわる」で おためしにもどる。デモ中に学級コードを入れたら デモは おわり（学級のセーブ）。
- 紹介用の中身（`portal/demo.ts`）：全部の章と3つの段をえらべる（`useCampaignStore` の `isUnlocked`・`isTierUnlocked`）・かけらは全単元 8（`applyDemoShards`）・**はじめて入ったときだけ** 💠9999・全系統 Lv20（`seedDemoOnce`。デモのセーブにだけ。しるし `catwars_demo_seeded_v1`）。
- 体験のタブでは デモにしない。デモの端末で体験のリンクを開いたら 遊ばせない（`trialOnDemoDevice`。学級の端末と同じ理由）。

## スタミナ（SANMON と共通）
- 数えるのは サーバ（`sanmon_status`／`sanmon_spend`）。CAT-WARS は 数を決めない。
- **出撃の あとの 読みなおしは スタミナと 町だけの 軽い 読み**（2026-12-29。kit 0.51〜の `fetchSanmonStatus(…, { prev, lite: true })`＝サーバの `sanmon_status_lite`。熟達・テスト・日数は 使っても かわらないので 前の まま）。くんれんじょうの あと・名乗り・月の ちずは 熟達を 見るので 全部の 読みの まま。軽い 読みは `statusAt` を 進めない（ちずを 開けば ちゃんと 読む）。`npm run test:net` の [6b]。
- **出撃1回 ＝ SANMON の ぼうけんのバトル1回**。サーバの `sanmon_spend` は reason に「@町」があると、その町の達成度で 数を決めなおす（100％→2・75％→3・50％→4・それより下→5。**送った数は使わない**）。
  画面の「1回 n」は kit の `sanmonBattleCost`（達成度は `sanmonTownMastery`。SANMON と同じもの。CW-5b で CAT-WARS の写しを消した）。
- reason は `catwars@<町の key>`。町は **その戦いで 出る 単元 ∩ 出題の範囲のうち、町のスタミナが いちばん多い町**（同じなら 1回の数が少ない町、それも同じなら 学習の順で先）。サーバが 町 → 共通 の順に使う。名乗っている子も 体験版（端末）も 同じ関数（`portal/stamina.ts` の `candidateTowns`・`sortieStamina`）。
  - **章の戦い・遠征・なかまの基地・同時対戦＝範囲の単元ぜんぶ（どの町でも 使える）**。区画の戦い・主＝その区画の単元1つ／パトロール＝わすれかけの単元／伝説の げきたい・試練＝その伝説の区画（`startSortie(formation, { units })`。`CatWars.tsx` の `sortieUnits`）。**出撃メンバーの系統（`FAMILY_UNITS`）は 町えらびに 使わない**（かけら・スキルの 表示だけ。2026-12-16 先生が決めた。前は 系統で 町を えらんでいたため、章の戦いの 問題の 単元と あわず、体験版で ためられない 町を 案内していた）。
  - 出題の範囲（先生が閉じた単元・体験版に出していない単元は のぞく）の 外の町は えらばない・案内しない。区画の単元が 範囲の外なら スタミナを 使う前に 関門が 止める（`kind: 'scope'`）。
  - 画面（`SortieStamina`）：使える町が 2つ いじょう →「この 戦いは どの 単元の スタミナでも 出撃できるよ（いちばん 多い 町から 使う）」／1つ →「『○○』の 町の スタミナを 使うよ」。たりないときの「くんれんじょうで ためる」は、町が 1つなら その単元の くんれんじょうを じかに ひらく・2つ いじょうなら 範囲の 単元の 一覧。範囲に 単元が 無ければ「せんせいに たいけんの 単元を ひらいて もらってね」（ボタンは 出さない）。試験 `scripts/portalTest.ts` [5]・`trialStaminaTest.ts` [3b]・e2e `scripts/e2e/stamina.mjs`。
- eventId は 1出撃に1つ（`catwars-<時刻>-<乱数>`）。通らなかったら 同じ eventId で やりなおす（二重に引かれない）。通ったら次は新しい id。2回おしても 1回ぶん。
- 出す場所：ホーム（共通・町のスタミナの多い順）と、陣地づくりの「出撃！」の上（その出撃の町・町・共通・1回の数・あと何回）。
- **関門**（`gate.ts`）：戦闘は かならず `startSortie` を通る。`CatWars.tsx` の `battleTicket` は 関門が通ったときにしか できず、戦闘の画面は きっぷが無いと出ない。
  - たりない → 出撃できない・「『単元名』の 単元アプリで れんしゅうすると たまるよ」（責めない）
  - 通信できない → 出撃させない（SANMON と同じ：`sanmon_spend` に とどかないと バトルは始まらない）
  - デモ・つないでいないビルド → スタミナを使わずに通す
  - おためし・体験版（学級コードなし） → **端末のスタミナ**を使う（下の「おためし・体験版の スタミナ」。2026-12-15〜）
  - **返事が おそい（2026-12-21）**：`sanmon_spend` を 待つのは 10秒（`NET.spendTimeout`）まで。すぎたら「サーバが こんでいるよ。もういちど おしてね」（`kind: 'busy'`）。**eventId は そのまま**。打ち切ったあとに とどいた 返事は 使わない（pending を 消さない・戦闘を はじめない）。もういちど おすと 同じ eventId で サーバが「もう 引いた」と 返すので 二重に 引かれず 出撃できる。使う前の 読み取り（モード・出題の範囲。いっしょに 読む）は 8秒まで（名乗っている子は 使わずに 'busy'＝閉じる／おためしは 制限なし）・ことわられた あとの モードの 読みなおしは 3秒まで。
  - 3秒 いじょう 待つときは ボタンの字を「サーバと はなしちゅう…」に（陣地づくり・対戦の「たたかう」と 出題範囲。`utils/useSlow.ts`。新しい 帯は 足さない）。

## モードの鍵（`catwars`・CW-5b）
- **CAT-WARS 専用の鍵 `catwars`**（`config.ts` の `CATWARS_MODE_KEY`）。先生が PRISM の SANMON タブで 学級ごとに開ける。**はじめは閉じている**
  （kit の `SANMON_MODES_DEFAULT_CLOSED`。サーバも 書いていなければ false）。平日モードの対象・番号ごとの停止も効く。サーバの `sanmon_spend` も reason の `catwars` を この鍵で確かめる。
  この鍵は **全体の鍵**。その下に 1つずつの鍵がある（次の節）。
  SANMON の「ぼうけん」の開け閉めとは べつ（ぼうけんが閉じていても CAT-WARS は開けられる・その逆も）。
- 閉じているとき：ホームの「出撃！」は押せる形のまま（灰色）。押すと わけ（`modes.ts` の `lockMessage`＝kit の `modeLockMessage`。先生が まだ → 「先生が まだ ひらいていないよ」・授業の時間 → 「いまは じゅぎょうの じかん。15:30から…」・番号ごとの停止 → 「せんせいと おはなししてね」）。
  **平日モードで閉じているときに押したら `reportLockHit(…, 'catwars')`**（PRISM の「押した回数」。サーバが3分に1回だけ残す。SANMON と同じ）。
  出撃の とちゅうで サーバに ことわられたら、モードを読みなおして わけを出す。
- モードは 名乗ったとき・アプリにもどってきたとき・2分ごと に読む（SANMON と同じ）。
- **遊んでいる とちゅうで閉じたら、すぐ ホームにもどす**（CW-5b。SANMON の App.tsx と同じ。2分ごと・タブにもどったときの読みなおしで気づく＝新しい通信は ふえない）。
  とちゅう＝出撃の準備（範囲・ステージ・メンバー・陣地づくり）と戦闘。ネコ部隊・あつめる・出撃バフ の画面は そのまま。
  ホームに「じゅぎょうの じかんに なったよ。つづきは 15:30から あそべるよ」／「先生が CAT-WARS を とじたよ。つづきは また こんどね」／「せんせいと おはなししてね」（`closedWhilePlayingMessage`）。
  その戦闘の 勝ちの ごほうび（💠・章の記録・星・図鑑・バッジ）は 無し・出撃で使った スタミナは もどらない（SANMON の ぼうけんも同じ）。
  （勝ち負けが もう決まって 結果画面が出ていたら、その結果は 決まった瞬間に 入っている。`utils/settleBattle.ts`）
  それまでに解いた問題の ごほうび（💠・⚡・XP・シールコイン）と 記録は のこる（1問ごとに 入るため）。

## 記録の送信（CW-5b）
- 戦闘の中で解いた問題を 1問1行で `learning_event` に送る（kit の `flushEvents({ appId: 'catwars', ...PORTAL }, logs)`。SANMON と同じ呼び方）。**名乗っているときだけ**（おためし・体験版・つないでいないビルドは のこしも しない）。
- 形（`bridge.ts` の `buildPortalLog`）：app_id `catwars`・skill_id は 単元アプリのまま・**module_id は カタログ `catwars`（kit）で その項目が入っている町**・label「たたかい：[単元アプリ] 項目名」・detail なし。
  **カタログ `catwars` に無い skill_id は送らない**。カタログは 1つの項目を 1つの町にだけ入れる（わり算の筆算の 検算などは ÷1けた）ので、戦闘の単元と module_id が ずれる項目がある（いまは 29項目。`npm run test:portal` の [10]）。
- スタミナに数えない しくみは サーバ（`apps.subject='ゲーム'`＋`_sanmon_pools` で `app_id <> 'catwars'`）。CAT-WARS の側は 単元アプリの app_id で送らないこと。
- **送れなかった分は 端末に のこす**（`outbox.ts`・鍵 `SAVE_KEYS.outbox`＝`catwars-portal-outbox`・直近500件・学級／おためし の入れかえの対象・サーバのセーブには入れない）。
  1件ごとに 名乗っていた子の id を付け、送るのは いま名乗っている子の分だけ（同じ端末で番号を変えても まざらない）。
  どこまで送れたかは kit の高水位（`lak_sent_ts_catwars`）、二重は サーバが event_id で はじく。
- **ことわられても 遊びは止めない**（SQL を流す前は `apps` に `catwars` が無いので `sync_events` が ことわった。2026-11-16 に流したので いまは 届く）。次の機会に 送りなおす。
- 間のあけ方（`answerSync.ts`）：1問ごとには 通信しない。解いたら **15秒あと**に まとめて（待っているあいだの問題も いっしょに。待ちは のばさない）・戦闘の おわり 0.5秒・タブを かくしたら すぐ・名乗ったとき。1度に送るのは1つだけ。
  SANMON は 2秒（れんしゅうの1問が長い）。CAT-WARS は 戦闘の中で 数秒ごとに解くので 長くした。

## セーブのサーバ保存（CW-5b）
- 表 `catwars_save`（kit の `saveCatwarsSave`／`loadCatwarsSave`）。中身は `saveBundle.ts` の `{ v, savedAt, stores }`。`saveSync.ts`。SANMON の `pushSave`／`pullSaveIfNewer` と同じ考え方：
  - **名乗っているときだけ**。送るのは 中身が変わったときだけ。いつ：問題を解いて10秒あと・1分ごと・タブを かくしたとき・戦闘の勝ち負けが決まったとき・戦闘の おわり・名乗ったとき（サーバの方が新しくなければ）。
  - 「中身が変わった」は、最後に送った（または取りこんだ）中身の目印（`saveHash`。stores だけから作る短いハッシュ。`savedAt` は入れない）を 端末に のこして くらべる（`SAVE_KEYS.sentHash`＝`catwars_portal_sent_hash`。学級／おためし の入れかえの対象・サーバのセーブには入れない）。
    2026-11-16 まで 目印が メモリの中だけで、アプリを開くたびに1回・別の端末で取りこんだ直後にも 同じ中身を 送りかえしていた（試験 [14]）。
  - 取りこむのは サーバの `savedAt` が この端末の `catwars_portal_saved_at`（最後に送った／取りこんだ時刻）より新しいとき。取りこんだら 画面を読みなおす。いつ：名乗ったとき・タブにもどったとき。
  - サーバを見ているあいだは 送らない（古いセーブで 新しいセーブを上書きしない）。
- **端末を変えて名乗ったとき**：サーバの方が新しいので 前の端末の つづきから 遊べる（試験 [14]）。
- **2台で同時に遊んだとき**：**最後にサーバへ送った方が勝つ**（`savedAt` は送った端末の時計）。もう1台は タブに もどったときに それを取りこみ、その端末で まだ送っていなかった分は なくなる。
  どちらも開いたまま遊びつづけると、1分ごとに送りあって 上書きしあう（SANMON と同じ。1人1台の運用で起きにくい）。
- 送る前に 使っていない `progress.mastery` を外した（CW-5b で ストアからも消した。古いセーブに のこっていても `merge` で すてる）。

## かけら
- 入口は `learn/shards.ts` の `unitShards` の1つ。スキル・レベルの上限・バッジ・図鑑は どれも ここを通る。
- 名乗っているとき：サーバの記録（kit の `sanmonShards`＝本番テスト8割の日・実力の階段の段。SANMON と同じ かけら）。`usePortal.ts` が `setServerShards` で わたす。
- おためし・つないでいないビルド・まだ読めていない：端末の数え方（まちがえずに3回 解けた項目の割合）。
- **章の開放（2026-12-11）にも 熟達を 使う**（`learn/chapterMastery.ts`。`docs/REBUILD_SPEC.md` §9）：名乗っているときは `fetchSanmonStatus` の `apps[アプリ].mastered`（5問れんぞく）を `usePortal.ts` の `readStatus` が 渡す。**通信は 足していない**（すでに 読んでいる ステータスと 出題の範囲を 使い回す）。記録の送り方は 変えない。

## 出題の範囲（2026-12-09）：SOL・体験版の公開範囲と そろえる
- 名乗っている子は **先生が SOL で 閉じた 単元アプリの 単元を 出さない**（サーバの `my_closed_apps`・kit の `fetchClosedAppsDetail`）。体験版（#trial）・おためしは **サーバの `trial_apps`（kit の `fetchTrialApps`）が 返す アプリの 単元だけ**。デモ・つないでいないビルドは 全部。
- **読めない（通信エラー）ときは 閉じる**（2026-12-10 先生と決めた。kit 0.38〜の 覚え `openCache`）：名乗っている子は、kit が **きょう読めた結果**を 使う。**それも 無ければ 出撃・くんれんじょうを 止めて**「つうしんが うまく いかないよ。すこし まってね」（`UnitScope.unavailable`。スタミナも 使わない）。
  「読めなければ 全部」に 戻さない。止めているあいだは **自動で やりなおす**（5秒 → 10秒 … 最大2分。`usePortal.ts` の `beginScope` が kit の `retryInMs` で タイマーを 立てる。つながったら 画面が 自分で 開く）。
  おためし・体験版は いままでどおり（kit の 体験のアプリ一覧の 覚えに したがう。読めなくて 覚えも 無ければ 制限しない。体験の項目の 開け閉めは kit の `trialAllows` が 読めないとき 閉じる）。デモ・つないでいないビルドは 全部。
- 単元とアプリの 対応は `learn/gradePack.ts` の `PACK_UNITS`（`appId`）。純粋な関数と 読みこみは `portal/scope.ts`（`openUnitKeys`・`narrowToScope`・`loadUnitScope`→`UnitScope { open, unavailable, retryInMs }`。試験は `npm run test:portal` の [19]・`npm run test:net` の [4]）。
- **出撃の はじめに 1回だけ 読む**：`usePortal.ts` の `beginScope()`（ホームの 出撃・遠征・なかまの基地・対戦・くんれんじょうを おしたとき）。結果は `usePortal` の `scope`・`scopeUnavailable`（`RangeSelect`・くんれんじょうが 閉じた単元を 出さない・読めないとき 文を 出す）。
  関門は `ensureScope()`（10分いないは 読みなおさない。**読めなかった結果は 使い回さない**）。問題ごとには 通信しない。名乗りが かわったら 範囲を わすれる。
- 開いている単元が **1つも 無い**と 関門が スタミナを 使う前に 止める（`kind: 'scope'`・「せんせいが たんげんを ひらくまで まってね」）。**読めない**ときは `kind: 'unavailable'`（上の文）。通ったときの 結果に `units`（範囲）。`CatWars.tsx` が えらんだ単元を しぼる（`narrowToScope`）。対戦の れんしゅう・へやも 同じ。
- **関門は 名乗っている子で モードが まだ 読めていない（アプリを 開いた直後）とき モードを 読む**（kit の覚えで 通信は 30秒に 1回まで）。読めなければ kit が ゲームのモードを ぜんぶ 閉じる（`_unavailable`）ので「つうしんが うまく いかないよ」と 出る（「先生が まだ…」と 言いまちがえない）。
- 開発の 確かめ：`window.__cwPortalMock({ closedApps: [...] })`（名乗っている子）・`{ trial: true, trialApps: [...] }`（体験・おためし）。通しの確かめは `scripts/e2e/failclosed.mjs`（下の「読めないときは 閉じる」）。

## 週がわりの遠征（CW-6a・2026-11-17）
仕様は `docs/REBUILD_SPEC.md` §5a。サーバの SQL は PRISM の `supabase/sql/2026-11-17-catwars-expedition.sql`（**流しずみ**。サーバに `catwars_expedition` がある〔2026-12-14 に確認〕。試験用 `…dryrun.sql`・戻し用 `rollback/2026-11-17-before-catwars-expedition.sql`）。
- 置き場所：`catwars/expedition/`（`week.ts` 週の きまり・`rules.ts` ルール・`expedition.ts` 週 → 遠征・難易度）、`store/useExpeditionStore.ts`（自分の星。鍵 `SAVE_KEYS.expedition`＝`catwars-expedition-v1`・サーバのセーブに入る）、
  `portal/expeditionSync.ts`（サーバ）、`utils/settleExpedition.ts`（結果を入れる）、`components/expedition/ExpeditionParts.tsx`（ホームのカード・説明・結果画面の欄）。
- 鍵・関門・スタミナ・体験版は **出撃と同じ**（別の鍵を足さない。`catwarsTrialKeyOf('expedition')` は `sortie`。遊んでいる とちゅうで閉じたら ホームにもどす の対象にも入れた）。
- 星を送る：`catwars_expedition_put(p_student_id, p_stars)`。**名乗っているときだけ**・**その戦いで 1問いじょう まちがえずに といたときだけ**（負けて 星0 でも「ちょうせん」として送る）・前より良い星のときだけ（端末でも くらべる）。
  週は **サーバの時計**（日本時間の月曜 0:00）。サーバは「鍵 catwars が開いている」「直近90分に CAT-WARS の出撃（`sanmon_spend` の reason `catwars@…`）がある」子だけ うけつける。
  送れなかった星は `pending` に1つ のこし、ホームの遠征のカードを出したとき・次の戦いのあとに 送りなおす（**週が かわったら すてる**＝前の週には書けない）。kit は使わず（版を上げずに すむように）kit の rpc と同じ形の fetch。
- 学級の合計：`catwars_expedition_class(p_student_id)`＝自分の学級の 今週と先週の「星の合計・目標（人数×1.5）・達成・自分の星」と 人数だけ。**ほかの子の星・順位は サーバが返さない**。ホームのカード・説明を開いたときに読む（1回 数百バイト）。
- ごほうび：目標を こえた週は、その週に ちょうせんした子（自分の星が サーバにある子）に シールコイン 🪙4（`EXPEDITION_GOAL_COINS`）。学級の合計を読んだときに 端末で入れる。もらった週は `claimed` に のこす（セーブに入るので 別の端末でも 2回目は無い）。
- おためし・体験版・つないでいないビルド：遠征は遊べる・自分の星は 端末に のこる・送らない・学級の合計は出さない（「おためしでは 学級の ほしには 入らないよ」）。デモ：学級の合計は 見本（30人・★38〜）、送らない・ごほうび無し。
- SQL を流す前：サーバに ことわられる → 遊びは止めない・学級の合計は「よみこみ中」のまま・星は 端末に のこる（同じ週のうちに SQL を流せば 送られる）。
- 開発のときだけ：`window.__cwExpeditionMock({ total, size, me, lastAchieved, trial })` で 学級の合計を差しかえる（本番のビルドには入らない）。

## なかまの 基地に いく（CW-6b・2026-11-17）
仕様は `docs/REBUILD_SPEC.md` §5b。サーバの SQL は PRISM の `supabase/sql/2026-11-17-catwars-base.sql`（**流しずみ**。サーバに `catwars_base` がある〔2026-12-14 に確認。6a の SQL のあと〕。試験用 `…base.dryrun.sql`・戻し用 `rollback/2026-11-17-before-catwars-base.sql`）。
- 置き場所：`catwars/friend/`（`baseShape.ts` 基地の形・見なおし・反転・下限／`samples.ts` みほん6つ／`friendAttack.ts` その日の3つ・戦場・敵の強さの合わせかた）、`store/useFriendStore.ts`（自分の きょうの星・💠の日。鍵 `SAVE_KEYS.friend`＝`catwars-friend-v1`・サーバのセーブに入る・約60バイト）、
  `portal/friendSync.ts`（サーバ）、`utils/settleFriend.ts`（結果を入れる）、`components/friend/FriendParts.tsx`（ホームのカード・相手をえらぶ画面・結果の欄）。
- 鍵・関門・スタミナ・体験版は **出撃と同じ**（別の鍵を足さない。`catwarsTrialKeyOf('friend')` は `sortie`。遊んでいる とちゅうで閉じたら ホームにもどす の対象にも入れた）。
- 自分の基地を しまう：`catwars_base_put(p_student_id, p_data)`。**名乗っているときだけ**（おためし・体験版・デモ・つないでいないビルドは 送らない）。`BaseBuilder` の `onLayoutEdited`（配置を かえたとき）から `noteLayoutEdited`。
  送るのは **かえたときだけ**：20秒あと（かえつづけているあいだは のばす）・前に送ってから 30秒いじょう・中身が 前と同じなら 送らない・陣地づくりを出る／出撃のとき・タブを かくしたとき。コアのほかに 1つも 置いていない配置は 見せない。
  **名乗ったとき・アプリを開いたときには 送らない**（同じ端末で 番号を かえたとき、前の子の配置を 新しい子の行に 書かないため。送るのは この端末の 陣地づくりで 配置を かえたときだけ）。送れなかったら のこして 次の機会（遊びは止めない）。
  形（`FriendBaseWire`）：`{ v:1, b:[["T",x,y],["C",x,y],…], lv:[コア,砲台,電撃,壁] }`（T コア・C 砲台・H 電撃トラップ・W 壁・A キャンプ。x 0〜9・y 0〜15）。いちばん大きい基地で 約250バイト・サーバの上限 2KB。
- なかまの基地を 読む：`catwars_base_offers(p_student_id)`＝**同じ学級の なかまの 配置を 3つまで**＋日づけ（サーバの時計・日本時間）。**student_id・番号・名前・更新時刻は 返さない**。端末は ぜんぶ `sanitizeFriendBase` で 見なおす（こわれたものは とばして 次を見る）。
  ホームの「なかまの 基地に いく」を 開いたときに 1回 読む（数百バイト）。つながらない・SQL を流す前：みほんで あそべる（「よみこめなかったよ」と出す）。
- **攻めたことは サーバに 残さない**（読むだけ。「攻めた」を 伝える関数・表は 無い。試験 [5]・[9] が 見ている）。星は 自分の端末（とセーブ）の きょうの分だけ。
- 星・💠：`settleFriend`（勝ち負けが 決まった瞬間に1回。battleId で二重を止める）。**その戦いで まちがえずに 1問いじょう といたときだけ**。きょうの 枠（A・B・C）ごとの いちばん良い星・その日 1回目の 勝ちの 💠100。日づけは 名乗っている子は サーバの日づけ（端末の時計を かえても 日が かわらない）。
  結果画面の 💠 は `BattleScene` の `expedition.loot`（その日 もらえるか）。もらえないときは「基地へ もどる」だけ（「💠0 ゲット」とは 出さない）。
- `BattleScene` の `expedition` の枠を 文だけ かえて 使う（`label`・`kicker`・`winLabel`・`loseNote`・`hideBoss`・`loot`）。`BaseBuilder` は `enemyBase`（相手の配置をうっすら出す）を 受けとる。
- おためし・体験版・つないでいないビルド：みほんの 基地 3つ（日ごとに入れかわる）。デモ：みほん（送らない・読まない）。
- 開発のときだけ：`window.__cwFriendMock({ count, fail, student })` で サーバを差しかえる（送ったものは `window.__cwFriendCalls`。本番のビルドには入らない）。

## 同時対戦（CW-6c・2026-11-17）
仕様は `docs/REBUILD_SPEC.md` §5c。サーバの SQL は PRISM の `supabase/sql/2026-11-17-catwars-versus.sql`（**流しずみ**。サーバに 対戦の関数がある〔2026-12-14 に確認〕。試験用 `…versus.dryrun.sql`・戻し用 `rollback/2026-11-17-before-catwars-versus.sql`）。
- 置き場所：`catwars/versus/`（`rules.ts` きまり・おきかたの見なおし・前半/後半の準備と計算・点／`match.ts` ラウンドの状態機械〔画面も通信も知らない。時計と送り先を外から もらう〕／`bot.ts` コンピュータの手・メモリの通り道・れんしゅう試合）、
  `net/broadcastLink.ts`（Realtime Broadcast。`@supabase/realtime-js` 2.116.0 を足した。SANMON と同じ版。対戦に入るまで読みこまない）、`portal/versusSync.ts`（へやの関数5つ）、`components/versus/VersusParts.tsx`（ホームのカード・へや・とく・おく・みる・結果）、`portal/versusDevMock.ts`（開発のときだけ）。
  **前の `net/lockstep.ts`・`net/transport.ts`（tick ごとの バケット）は つかわない**：ラウンド制なので 交換するのは ラウンドごとの「おきかた」と「結果の要約」だけ。2つの端末が 同じ入力から 同じ計算を する（ロックステップの考え方）。
- 鍵・関門・スタミナ・体験版は **出撃と同じ**（別の鍵を足さない。`catwarsTrialKeyOf('versus')` は `sortie`。遊んでいる とちゅうで閉じたら ホームにもどす の対象にも入れた）。
  へやに入る → 「たたかう」で `startSortie`（スタミナ）→ サーバの `catwars_versus_ready`（**へやに入った後の 出撃の記録が ある子だけ**）→ 合図で はじまる。同じへやで やりなおしても スタミナは 二重に 引かない（`spentRef`）。
  はじまったあと あいてが いなくなっても スタミナは もどらない（SANMON と同じ）。
- 名乗っているときだけ サーバに つなぐ（へや・入室・準備・でる）。おためし・体験版・デモ・つないでいないビルドは **サーバを 1回も よばない**（コンピュータが あいての れんしゅう試合）。
- **子どもの安全**：あいては「あいて」（`となりの 子`）。番号・名前・student_id は 画面・合図・サーバの返り値の どこにも 無い。勝ち負け・点・星・順位は サーバの表に 列が 無く、端末にも のこさない（対戦の結果の ストアは 作っていない）。
  ごほうびは 勝ち負けで 動かない（まちがえずに といた 問題の ぶんだけ。既存の `grantStudyReward`）。まけたときの 文は 責めない。
- 通信が つながらない（学校のネットなど）：ロビーに「つうしんが つながらないよ」と出す。れんしゅう試合へ 案内。
- 開発のときだけ：`window.__cwVersusMock({ student })`（サーバの関数は `window.__vsRpc`・合図は `window.__vsSend`／`__vsDeliver`。Playwright の `exposeFunction` で 2つの ページを つなぐ。本番のサーバ・Realtime には つながない）。`window.__cwVersusMatch`＝いまの 状態機械。

## 月の ちず（区画）と くんれんじょうの 3つの タブ（2026-12-14。段階1）
くわしくは `docs/REBUILD_SPEC.md` §10。
- **区画の 開け閉め**は kit の `sanmonUnits(status)`（SANMON の 町と 同じ 4つ）を `territory/core.ts` で 読むだけ。読む もとは 名乗っている子＝`usePortalStore.status`（`sanmon_status`・画面を ひらいたとき `refreshStatusSoft` で 1回）／おためし・体験＝端末の 台帳（`cw_train_ledger_v1`・`portal/townLedger.ts`）／デモ＝ぜんぶ ひらく。先生が 閉じた 単元は `portal/scope.ts` と 同じ 読み方（読めないときは 閉じる）。
- **記録の道は 3つ**：①戦闘の 問題＝app_id `catwars`（`answerSync.ts`）②くんれんじょうの れんしゅう・ほんばんテスト・実力の階段＝**単元アプリの app_id**（`portal/training.ts`・kit の `createSyncedStorage`）③区画の 戦い＝①と 同じ（戦闘）。①と ②を まぜない。
- **おためし・体験**の 道場（3つの タブ）は 端末だけ（通信 0件。体験版の `trial_hit` の 回数だけは 今までどおり）。**ほんばんテスト・階段の 入口で `forceSolo()`**。台帳は セーブの 入れかえの 対象（`TOWN_LEDGER_KEY`）で、サーバに 送る セーブには 入れない。
- **サーバに 送る セーブ**に `territory`（open・wins・flags）が 入る（545バイト・bundle 約 3.8KB）。サーバの 表・関数は **変えない**（セーブは 中身を 見ない 1つの JSON）。
- 体験版の 項目：「月の ちず」は `sortie` と 同じ（`trialFeatures.ts`）。

## まだ していないこと
- （2026-12-14 に 流しずみと 確認）同時対戦（`…catwars-versus*.sql`）・週がわりの遠征（`…catwars-expedition*.sql`）・なかまの 基地（`…catwars-base*.sql`）のサーバの SQL。遠征の表 `catwars_expedition`・基地の表 `catwars_base` は サーバの `_export_tables()` に入っている。
- （2026-11-16 に済んだ）サーバの SQL（`docs/CW5B_SERVER_PLAN.md` §5）。先生が SANMON タブで CAT-WARS を開ける → 名乗った子が出撃できる・たまっていた記録が送られる。
- Vercel の本番の環境変数（上の「本番の Vercel に入れる手順」）。
- 1問の最初のまちがいの型：いまの `apps/` の `onMiss` は 何も わたさないので 入れていない。

## saveBundle の大きさ・圧縮（2026-12-15。`npm run test:portal` の [8]・[8b]・[14]）
**サーバに送る形は 圧縮**（ムシカードバトルの `cloudSave.ts` と おなじ：`catwars/portal/saveCodec.ts`）。`catwars_save_put` の `p_data` は `{ v: 2, game: <JSON を gzip → base64>, ver: <セーブの版>, at: <savedAt> }`。
サーバの表・関数の形は かえない（jsonb のオブジェクトを そのまま あずける。PRISM は 中身を 読まない）。読むほうは **古い形（`{v:1, savedAt, stores}`）も 新しい形も 読む**（`unpackBundle`）。こわれた gzip・知らない版は 取りこまない（端末の セーブを 守る）。
`CompressionStream`／`DecompressionStream` が 無い 端末は 古い形で 送る（読めなくなる ことは 無い）。古い版の アプリは v:2 を 読まずに 捨てる（こわさない）。
めやすは **送る形（圧縮ずみ）で 7KB**（`SAVE_BUNDLE_TARGET_BYTES`）・圧縮の前は 24KB（`SAVE_BUNDLE_RAW_BYTES`。ストアに ためすぎない ための 目安）。サーバの上限は 128KB。
ストアの 中身も へらした（見た目・中身は そのまま。`partialize`）：player は 💠だけ（`maxGold` は 定数から もどす）・campaign は `lossStreak: 0` の行を 書かない・army は 初期値の（Lv1・XP0・戦0）の行を 書かない。
4週間ぶんの 想定で 圧縮の前 7.2KB → 5.2KB・**送る形 2.4KB**。いちばん 大きい 想定（410項目の study・全章3段・Lv60・15区画・個体30・研究ぜんぶ・伝説ぜんぶ・遠征8週・収集400回）でも **圧縮の前 18.0KB・送る形 6.8KB**（study が 10.4KB で いちばん 大きい）。
名乗っていない子（おためし・体験・デモ）は 送らない（通信 0件）。

### これより前の 記録（圧縮の前）
4週間ぶん（まちがえずに 約1500問・59項目・全章3段・遠征4週・なかまの基地の きょうの星）で **6,351 バイト**（めやす 7KB 以下。2026-12-11 に単元が 12→15 になり 6,836 バイト。CW-6a で 遠征 約0.2KB を足して 6KB → 6.5KB。CW-6b の なかまの基地の記録は 約60バイト。サーバは 64KB まで）。CW-5b のときは 6,061 バイト：study 1.6KB・player 1.4KB（`troops` 1KB）・campaign 1.2KB・collection 0.7KB・army 0.5KB・progress 0.35KB。
CW-5a のときは 15.3KB（`progress.mastery` が 9.2KB。どこからも読まれていなかったので CW-5b で消した）。
`study`（項目ごとの まちがえずに解いた回数）は 項目の数だけ ふえる（全314項目で 約8KB の見こみ）。ぜんぶ あそびきっても 15KB くらい。

## いちど ひらいた 区画は 閉じなおさない（2026-12-15。3つの ゲームで 1つの 一覧）
- 区画（CAT-WARS）・マップ（ムシカードバトル）・町（SANMON）の key は おなじ（SANMON の 単元の key）。**いちど ひらいた町の 一覧は サーバの 表 `sanmon_town_open`**（足すだけ。子ども別）で、**3つの ゲームが おなじ 一覧を 読む**。
- 書くのは これまでも **kit の `fetchSanmonStatus`**（メーターが 開いた町を `sanmon_town_open_mark` で あずける）と、**ゲームが「ひらいた」と 分かった とき kit の `markOpenedTowns`**（CAT-WARS は 月の ちずを ひらいたとき `markOpenedRegions`）。同じ町は 二度 送らない・足すだけ・同じ行は 何も しない。
- 読むのは **kit の `loadOpenedTowns`**（サーバの `sanmon_town_open_list`。`sanmon_status` の 重い 計算を しない）。openCache の きまり：きょうの 覚え・60秒は 通信しない・失敗は 5秒→最大2分・8秒で 打ち切り。**読めないときは 端末の 覚え（`lak_opened_towns_v1`）・それも 無ければ 空＝4つの 条件で 決める**。ひらいた 区画は 通信障害で 閉じない。
- **区画を ひらく条件**（`territory/core.ts` の `regionLockOf`）：先生が 閉じた 単元（SOL・体験版に 出していない）は **これまでどおり 閉じる（いちばん 先に 見る）**／そうでなければ「この 端末で ひらいた」または「一覧に ある」または「4つの条件」。`portal/openedTowns.ts` が kit の 新しい関数を 古い kit でも こわれない 形で 呼ぶ（`usePortal` の `opened`・`refreshOpened`・`markOpenedRegions`。アプリの 起動・戻ってきたとき だけ。固定の `setInterval` は 足さない）。
- 名乗っていない子（おためし・体験・デモ）は 一覧を 読まない・書かない（通信 0件）。試験は `npm run test:territory` の [2b]。
- サーバの SQL は PRISM の `supabase/sql/2026-12-15-town-open-list.sql`（`sanmon_town_open_list` を 足す。`2026-12-11-sanmon-town-open.sql` の あとに 流す）。アプリ側は 関数が 無くても（読めない＝端末の 覚え）動く。

## おためし・体験版の スタミナ（2026-12-15）
- 名乗っている子は これまでどおり サーバの スタミナ（SANMON と 共通）。**おためし・体験版（学級コードなし）は 端末の中だけで 同じ きまりで 数える**：`training/staminaCore.ts`（純粋）・`portal/trialStamina.ts`（保存 `cw_train_stamina_v1`）。**デモは これまでどおり スタミナを 使わない**。
- **たまる**：くんれんじょうの れんしゅう・ふくしゅうの ノーミスの正解（`portal/training.ts` の `record` が 'local' のとき）。kit の `sanmonTrialEarn`（SANMON の おためしと おなじ）：+1・1項目 1日 5まで・熟達した項目は 半分・町は 50まで。数は kit の `SANMON_TRIAL_RULES`。本番テスト・ボス・実力の階段・戦闘の問題・まちがい・とちゅうで やめた記録は たまらない。日づけは 日本時間。
- **へる**：出撃の関門（`gate.ts` の `deps.local`）。町の えらびかた・1回の数・たりないときの 文は 名乗っている子と おなじ（`sortieStamina`・`shortageMessage`。1回の数は 端末の 熟達から kit の `sanmonBattleCost`）。共通スタミナは 無い。はじめは 0。
- 画面の 文は「くんれんじょうで スタミナを ためよう」（`PortalCard` の `SortieStamina`・ホームの 説明）。たりないときは「くんれんじょうで スタミナを ためる」ボタン。
- サーバには 送らない（セーブにも 入れない）・通信 0件。学級コードを 入れると 入れかわる（鍵が `cw_train_` ではじまる）。試験は `npm run test:portal`（`scripts/trialStaminaTest.ts`）。

## くんれんじょう（訓練場）の 記録の送り方（2026-12-10）
SANMON の「スタミナ道場」と同じしくみ。くわしいきまりは `docs/REBUILD_SPEC.md` §8。**戦闘の問題の記録（app_id `catwars`）とは 別の道**。
- **名乗っている子（学級）**：解答画面が 作った記録を、`apps/_shims/progressStore` の受け取り口（`setDojoSink`。くんれんじょうの画面が ひらいている あいだだけ つなぐ）で 受け、
  `portal/training.ts` が **単元アプリの app_id** で 送る。送るのは kit の `createSyncedStorage({ appId: 単元アプリ })`（`sync_events`＝1問ごと／`sync_skill_state`＝到達。まとめて 約30秒 あと・画面を閉じるときと スタミナを読む前は すぐ。kit 0.53.0〜）。サーバから見ると「その子の もう1台の端末」。
  - 端末の下書きの鍵：`cw_train_<名乗りの id>_<単元アプリ>`（名乗りごと。ほかの子の熟達を その子の記録として 送らない）・実際に付いた名前の覚え `cw_train_learned`（`TRAINING_KEY_PREFIX`＝`portal/saveKeys.ts`）。
    学級／おためし の セーブの入れかえの 対象（`isProfileKey`）。**サーバに送る セーブ（`saveBundle`）には 入れない**。
  - 読むのは サーバの `sanmon_dojo_today`（きょうの 項目ごとの分・熟達・cap）と `my_skill_state`（じぶんの記録）と `sanmon_status`（スタミナ）。数えるのは サーバ。
  - 解いたあとの 読みなおしは `portal/usePortal.ts` の `refreshStatus`（スタミナだけ）。間かくは `portal/netPolicy.ts`（8秒・失敗は 最大2分）。
- **おためし・体験版・つないでいないビルド**：`cw_train_local_<単元アプリ>` に 端末だけ。サーバの関数は 呼ばない（通信 0件）。**デモは 受けない**。おためし・体験は ここで 解いた 正解が 端末の スタミナに なる（`cw_train_stamina_v1`）。
- 試験：`npm run test:training`（記録の app_id・名乗りごとの分離・通信 0件・数え方・セーブの入れかえ）。

## モードごとの 開け閉め（`cw_*` 8つ。2026-12-23。kit 0.49〜）
先生が PRISM の CAT-WARS タブで 1つずつ 開け閉めする。きまりは **`catwars/portal/modes.ts` の 1か所**（純粋な関数。通信しない）。

| 鍵 | 中身（画面 view・戦いの種類） |
|---|---|
| `cw_chapter` | 章の 出撃（章えらび `stage`） |
| `cw_territory` | 月の ちず（区画・主）・研究所 |
| `cw_expedition` | 週がわりの 遠征 |
| `cw_patrol` | パトロール |
| `cw_legend` | 伝説の 戦い（げきたい・試練）。閉じているあいだは 出会いの 抽選も しない |
| `cw_friend` | なかまの 基地 |
| `cw_versus` | 同時対戦（**書いていなければ 閉じている**） |
| `cw_training` | くんれんじょう（どの 入口からも） |

- 出撃の じゅんび（`range`・`formation`・`prep`）と 戦闘は **戦いの種類**で きまる（`fightModeOf`：パトロール → 伝説 → 区画 → なかま → 遠征 → それ以外は 章）。
- **先に 全体の鍵 `catwars`、次に `cw_*`**（`modeLock`）。サーバは 全体が 閉じていれば `cw_*` も ぜんぶ false で返す。平日モードは `_catwars_hours`。
- **番号ごとの停止は `_catwars_student_lock`**。SANMON の `_student_lock` は もう CAT-WARS を 止めない（`cw_*` を 返さない むかしの サーバの覚えで 全体が 閉じているときだけ 停止の文）。
- **名乗っていない子（おためし・体験版・デモ）は 何も 閉じない**（`childLock`。モードを 読まない）。名乗っている子で 読めない（`_unavailable`）ときは 閉じる。
- 入口：ホームの カード・「つぎに やること」（閉じた モードは すすめない。ぜんぶ 閉じていれば 図鑑）・きょうの 3つ・章えらび／月の ちず／研究所／パトロール／陣地づくりの 中の「くんれんじょう」「月の ちず」・伝説の ボタン に 🔒 と文。押しても 入らない。
  授業の時間で 閉じているときは **閉じている鍵**で `reportLockHit`（全体が 閉じていれば `catwars`。サーバが 3分に1回だけ 残す）。
- 出撃の 関門（`gate.ts`）は `startSortie(formation, { mode })` の 鍵が 閉じていれば **スタミナを 使う前に** 止める（`sanmon_spend` が 確かめるのは 全体の鍵だけ）。
- とちゅうで 閉じたら ホームへ。見るのは **いま 遊んでいる画面の鍵だけ**（ほかの モードで 遊んでいる子は もどさない）。文は「先生が {月の ちず など} を とじたよ。つづきは また こんどね」。
- 同時対戦が 閉じているあいだは へやの 通信（ようすの 読みなおし・「でる」・合図の「やめた」）を 出さない。へやは サーバで じかんぎれに なる。
- サーバは `catwars_versus_*`（作る・はいる）・`catwars_base_offers`・`catwars_expedition_put` でも その鍵を 確かめる（`MODE_CLOSED`）。
- 確かめ：`npm run test:portal`（`scripts/modesTest.ts`）・Playwright `scripts/e2e/modes.mjs`。

## 読めないときは 閉じる（2026-12-10。kit 0.38〜）
開け閉めの 読み取りが 「読めなければ 開く」だと、通信障害（授業中に サーバが 重いとき）に 先生が 閉じた単元・ゲームが 開いてしまう。kit が ぜんぶ「きょう読めた覚え、無ければ 閉じる」に そろえた（kit の CLAUDE.md・`sync/openCache.ts`）。CAT-WARS の側：
| 読むもの | 読めないとき |
|---|---|
| モードの鍵 `catwars`（平日モード・番号ごとの停止こみ。`fetchSanmonModes`） | きょうの覚え（平日モードの 時刻だけ 端末の時計で やりなおす）。覚えも 無ければ ゲームのモードを ぜんぶ 閉じる（`_unavailable`）＝出撃・遠征・なかま・対戦・くんれんじょうの 入口が 🔒「つうしんが うまく いかないよ。すこし まってね」。遊んでいる とちゅうで そうなったら ホームに もどす |
| 単元の開け閉め（`fetchClosedAppsDetail`） | きょうの覚え。無ければ 出撃・くんれんじょうを 止める（上の「出題の範囲」）。自動で やりなおす |
| 体験の項目・体験に出すアプリ（`loadPortalConfig`・`fetchTrialApps`） | 体験中は 項目を ぜんぶ 閉じる（kit の `trialAllows`）。体験・おためしの 範囲は 覚えが 無ければ 制限なし（いままでどおり） |
名乗っていない子（おためし・デモ）は 開け閉めを 読まないので いままでどおり。確かめ：`npm run test:portal` の [19]・`npm run test:net` の [4]・Playwright `scripts/e2e/failclosed.mjs`（写真 `docs/shots/failclosed-*.jpg`）。

## 通信の間かくのきまり（2026-12-10。通信障害対策）
SANMON で 1学級（約35人）が いっせいに 通信して 全通信が 504 に なった（2026-12-09・12-10）。CAT-WARS も **回数を へらし・いっせいに 動かさず・失敗したら 間を のばす**。
数は `catwars/portal/netPolicy.ts` の `NET`（式は SANMON の `services/netPolicy.ts` と おなじ：ばらつき `jitter` ±20%・指数バックオフ `backoffDelay` ±25%）。検査は `npm run test:net`（`npm run check` に 入っている）。**ここの数を かえたら この表も 直す。**
| 通信 | 間かく・まとめかた | 失敗したとき |
|---|---|---|
| 記録（戦闘の問題。`answerSync.ts`） | 解いてから 15秒（±20%）まとめて 1回（待っているあいだは のばさない）・戦闘の おわり 0.5秒・タブを かくしたら すぐ（force） | 5秒 → 10 → 20 … 最大2分（±25%）で **自動で やりなおす**。失敗中は 記録が ふえても のばした間を まもる・force も 5秒に 1回まで。送れたところまでは kit が 覚えている（同じ分は 送りなおさない） |
| セーブ（`catwars_save_put`。`saveSync.ts`） | 成功したら 次は **30秒（±20%）あける**（問題を解いて 10秒あと・60秒ごと（±20%）・戦闘の おわり の 呼び出しは この間は 送らない）。タブを かくしたときは force（あけない）。中身が 同じなら 送らない（目印） | 15秒 → 30 → 60 … 最大10分。force も 失敗中は 5秒に 1回まで。**同じ中身を 失敗のたびに すぐ 送りなおさない** |
| セーブの取りこみ（`catwars_save_get`） | 名乗ったとき・アプリを 開いたとき・**60秒 いじょう はなれていた 画面に もどったときだけ** | 5秒 → … 最大2分 あける |
| スタミナ・町（`sanmon_status`。`usePortal.ts`） | 重なったら 1本。**8秒いないに 読んでいれば 読まない**。画面に もどったときは 60秒 いじょう はなれていたときだけ。**出撃で スタミナを 使ったあとは スタミナだけ**（モードは 読まない） | 5秒 → … 最大2分。force（名乗り・出撃のあと）も 5秒に 1回まで |
| モード（`sanmon_modes`） | 30秒いないは 読まない（kit の 覚えも 30秒）。定期の 読みなおしは **2分ごと（±20%）**・画面に もどったときは 60秒 いじょう はなれていたときだけ | **4分 → 5分に のばす**。読めなくて 閉じているときだけ 5秒 → 10 → … 最大2分で 早めに やりなおす（つながったら すぐ 開けるため） |
| 出撃の関門（`sanmon_spend`。`gate.ts`） | 子どもが おしたときに 1回。自動で 送りなおさない | **10秒で 打ち切り**（同じ eventId で 子どもが もういちど）。前の 読み取りは 8秒まで・あとの モードの 読みなおしは 3秒まで |
| 出題の範囲（`my_closed_apps`・`trial_apps`） | 出撃の はじめに 1回（kit の 覚えで 60秒は 通信しない）。10分は 使い回す | 5秒 → … 最大2分（kit の `retryInMs`）で 自動で やりなおす（読めたら とまる） |
| 遠征（`catwars_expedition_class`・`_put`） | 学級の合計は **60秒は 読みなおさない**（ホームに もどるたびには 読まない）・重なったら 1本。星を送るのは 戦闘のあと | 読む・送る とも 5秒 → … 最大2分。force（戦闘の おわり）も 5秒に 1回まで |
| なかまの基地（`catwars_base_offers`・`_put`） | 読む：同じ子・同じ日なら **60秒は 読みなおさない**・重なったら 1本。しまう：配置を かえたときだけ 20秒あと・前に送ってから 30秒いじょう・中身が 同じなら 送らない | 読む：5秒 → … 最大2分（そのあいだは みほん）。しまう：30秒 → … 最大10分で 自動で やりなおす |
| 対戦のへや（`catwars_versus_state`） | ロビーの 読みなおし **10秒（±20%）**（前は 4秒）。へやを つくる・入る・たたかう は 子どもが おしたとき 1回ずつ | 20秒まで のばす。**「あいてが いなくなった」の 判定は 合図（Realtime）の `pg`＝3秒ごと・25秒 聞こえなければ（`versus/rules.ts`）で、この読みなおしには よらない**（サーバの へやの表は 来ているかを 見ていない） |
| くんれんじょう（`sanmon_status`・`sanmon_dojo_today`・`my_skill_state`） | 解いたあとの スタミナの 読みなおしは 4.5秒（±20%）あとに 1回・**8秒いないに 2回 読まない**。きょうの分・じぶんの記録は 単元を はじめて えらんだとき 1回 | 5秒 → … 最大2分。モードは 読まない |
- 失敗を「また すぐ」で 送りなおさない（35人が いっせいに やりなおして つまりを ひどくする）。やりなおしには かならず ばらつき（`jitter`・`backoffDelay`）を 入れる。
- 名乗りが かわったら 間かくを ぜんぶ リセットする（新しい子は すぐ 読める・送れる。`usePortal.ts` の `resetNetGates`・`saveSync.reset()`・`resetAnswerSync()`）。
- **サーバの 負荷の見積もり**：SANMON の `scripts/load-test.mjs` は SANMON の通信の形。CAT-WARS の 通信は 子ども1人 毎分 おおよそ 記録 4回・セーブ 1回・モード 0.5回（これまで 記録 〜4回・セーブ 1〜6回・モード 0.5回＋もどるたびの 読み 2回）。

## 出撃まで サクサクに：画面と 問題の 読みこみ（2026-12-21）
弱い回線（1.5Mbps・遅れ 150ms）で 出撃メンバー→陣地づくりが 長くかかっていた（全単元の 問題の部品を 先に 読み、次の 画面の ファイルが うしろに 並んだ）。
- **問題の部品は 単元（アプリ）ごと**（`learn/gradePack.ts` の `loadUnits`・`apps/registryLoaders.ts`）。画面は `apps/registry`（全部いり）を 読まない。読むのは その戦いで 出る 単元だけ。**ぜんぶ 決まってから 手札を 配る**（はやい 単元に かたよらせない。10秒＝`NET.packWait` 止まったままなら 読めた単元だけ）。読めなかった単元は のぞく・全部 だめなら「もういちど」・**失敗した import を 覚えない**。同時対戦は ぜんぶ 読めたときだけ 配る（2人の 手札を 同じに）。
- **数えるだけの 画面は 部品を 読まない**（`unitSkillIds` は カタログから。出撃メンバー・ネコ部隊）。部品が 無い 項目は `NO_ROUND_SKILLS`（`npm run test:load` の [1] が 部品と 見くらべる。apps を 同期して 項目が かわると ここで 落ちる）。
- くんれんじょう：単元の 一覧は すぐ 出し、「きょう あと いくつ」は 読めた 単元から。えらんだ 単元は すぐ 読む。
- **先読みは「次の 画面 → 問題」**：ホームが 落ちついたら 章えらび・出撃メンバー（「データ節約」では しない）→ 出撃メンバーで 陣地づくり・戦闘 → 陣地づくりで その戦いの 問題（`lazyScreen` の `preload`）。
- はかる：`scripts/e2e/loadtime.mjs`（回線を しぼって 画面ごとの 時間・ファイルの 数と 量・おそい `sanmon_spend`）。

## わすれかけ・きょうの 3つ・学級の 協力目標（2026-12-14）
- 読むのは kit 0.47.0 の `useDueSkills`（サーバの `my_skill_state`。30分は 通信しない）と `useClassWeekGoal`（`my_class_week_goal`。10分）だけ。`CatWars.tsx` が 1か所で 読み `portal/due.ts` に 置く。送る ものは ふえない・固定の `setInterval` を 足さない。名乗っていない・体験・デモは 通信 0件・何も 出さない。
- **「読めたか」は kit の 結果の `at`（読んだ時刻）で 決める**（`setDue`。kit の フックは 読む前に `{ ok: true, at: 0 }` を 返すので、`ok` だけで 決めると「読めて 0こ」と まちがえて きょうの 3つを わすれかけ なしで 決めてしまう）。
- わすれかけ・にがての 項目は 出題の 範囲（`portal/scope.ts`）の 中だけ。問題カードに「🍂 ひさしぶり」・くんれんじょうでは いちばん上。まちがえずに といたら その日 1回だけ ⚡+1（`DUE_REVIEW_BONUS_ENERGY`。速さでは 出さない）。記録の 道（戦闘＝`catwars`・くんれんじょう＝単元アプリ）は かえない。
- きょうの 3つ（`portal/today3.ts`・`components/home/TodayParts.tsx`）は 端末の 中だけで その日の はじめに 決めて のこす（`catwars-today-v1`。サーバに 送る セーブに 入れない）。学級の 目標は 合計と 人数だけ（週がわりの 遠征の 星とは べつ）。
