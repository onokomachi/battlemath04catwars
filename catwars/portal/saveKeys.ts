/**
 * CAT-WARS の セーブ（zustand の persist）の localStorage の鍵。**ここ1か所だけに書く**（CW-5a）。
 *
 * ストアは `persist(..., { name: SAVE_KEYS.xxx })` で ここを読む。
 * 学級／おためし の入れかえ（portal/saveProfile.ts）と、サーバに送るセーブのまとめ（portal/saveBundle.ts）も ここを読む。
 * ストアを足したら ここにも足す（`npm run test:portal` が、persist のあるストアの鍵が ぜんぶ ここに あるかを見る）。
 * ストアではない鍵（送れていない記録）は NON_STORE_KEYS にも書く。
 */
export const SAVE_KEYS = {
  player: 'neo-academia-player',
  progress: 'neo-academia-progress',
  army: 'neo-academia-army',
  base: 'catwars-base-v2',
  campaign: 'catwars-campaign',
  study: 'catwars-study',
  review: 'catwars-review',
  skillsSeen: 'catwars-skills-seen',
  collection: 'catwars-collection-v1',
  /** 週がわりの遠征の 自分の星・ごほうびを もらった週（CW-6a。store/useExpeditionStore.ts） */
  expedition: 'catwars-expedition-v1',
  /** なかまの 基地を 攻めた 自分の記録（きょうの星・💠を もらった日。CW-6b。store/useFriendStore.ts）。サーバのセーブに入る */
  friend: 'catwars-friend-v1',
  /** 月の ちず（15区画）の 自分の記録（いちど ひらいた 区画・勝ち・制圧の 旗。2026-12-14。store/useTerritoryStore.ts）。サーバのセーブに入る */
  territory: 'catwars-territory-v1',
  /** ネコの 個体（救出で 手に入る・クセつき。2026-12-14 段階2。store/useIndividualStore.ts）。サーバのセーブに入る */
  individuals: 'catwars-individuals-v1',
  /** 研究所の 研究の 進み（区画ごとに 4つの 数。2026-12-15 段階3。store/useResearchStore.ts）。サーバのセーブに入る */
  research: 'catwars-research-v1',
  /** 伝説の 宇宙ネコ（出会い・撃退・試練・仲間。2026-12-15 段階4。store/useLegendStore.ts）。サーバのセーブに入る（約 0.1KB） */
  legends: 'catwars-legends-v1',
  /** パトロール（わすれかけ ミニ戦）の きょう ごほうびを もらった 日・回数（2026-12-15 段階5。store/usePatrolStore.ts）。サーバのセーブに入る（約 15バイト） */
  patrol: 'catwars-patrol-v1',
  /** 学級ポータルへ まだ送れていない 1問の記録（直近500件。portal/outbox.ts）。ストアではない・サーバのセーブには入れない */
  outbox: 'catwars-portal-outbox',
  /**
   * 最後に サーバへ送った（または サーバから取りこんだ）セーブの中身の目印（短いハッシュ。portal/saveSync.ts）。
   * 同じ中身なら 送らない（アプリを開くたび・取りこんだ直後に 送りなおさない）。ストアではない・サーバのセーブには入れない
   */
  sentHash: 'catwars_portal_sent_hash',
  /**
   * 案内役（スケにゃん）の チュートリアルを 見おわった 画面の 一覧（2026-12-09。guide/seen.ts）。**端末にだけ のこす**（サーバには 送らない・セーブに 入れない）。
   * 学級／おためし の入れかえには 入る（そのセーブの子が 見たかどうか）
   */
  guide: 'catwars-guide-seen-v1',
  /** スマホ縦の戦場の「2本指で うごかす」案内を 見せた か（2026-12-13。BattleScene）。**端末にだけ のこす**（サーバには 送らない・セーブに 入れない） */
  pinchHint: 'catwars-pinch-hint-v1',
  /**
   * ホームの「きょうの 3つ」と、きょう 解いた「わすれかけ」の覚え（2026-12-14。portal/due.ts・today3.ts）。日本時間の日付が かわったら 捨てる。
   * **端末にだけ のこす**（サーバには 送らない・セーブに 入れない）。学級／おためし の入れかえには 入る（その子の きょうの分）
   */
  today: 'catwars-today-v1',
  /**
   * 動画の 差しこみ口（ui/PopVideo）の「その日は もう 見せた」覚え（2026-12-14。出撃の動画 `sortie` が 1日1回）。
   * 日本時間の日付が かわったら 捨てる。**端末にだけ のこす**（サーバには 送らない・セーブに 入れない）。
   */
  popVideo: 'catwars-popvideo-v1',
  /**
   * オープニングで「おと」を オンに したか（2026-12-16。intro/Intro.tsx）。オンに した子は 次も オンで はじめる（ブラウザが 音つきの 自動再生を ことわったら 音なしで はじめる）。
   * **端末にだけ のこす**（サーバには 送らない・セーブに 入れない）。
   */
  introSound: 'catwars-intro-sound-v1',
} as const;

/** ストアではない鍵（学級／おためし の入れかえには入るが、サーバに送るセーブ＝saveBundle には入れない） */
export const NON_STORE_KEYS = ['outbox', 'sentHash', 'guide', 'pinchHint', 'today', 'popVideo', 'introSound'] as const;

/** zustand の persist で しまっている ストアの id（saveBundle が まとめる） */
export type SaveStoreId = Exclude<keyof typeof SAVE_KEYS, (typeof NON_STORE_KEYS)[number]>;
export const STORE_IDS = (Object.keys(SAVE_KEYS) as (keyof typeof SAVE_KEYS)[])
  .filter((k): k is SaveStoreId => !(NON_STORE_KEYS as readonly string[]).includes(k));

export const SAVE_KEY_LIST: readonly string[] = Object.values(SAVE_KEYS);

/**
 * くんれんじょう（訓練場）の 端末の記録の鍵の 前の部分（2026-12-10。portal/training.ts）。単元アプリごと・名乗りごとに 1つ
 * （`cw_train_<名乗りの id か local>_<単元アプリ>`）。**単元アプリの app_id で 送る記録の 下書き**で、戦闘のセーブ（上の SAVE_KEYS）ではない。
 * サーバに送る セーブ（saveBundle）には 入れない。学級／おためし の入れかえには 入る（`isProfileKey`＝portal/saveProfile.ts が 前の部分で 見分ける）。
 */
export const TRAINING_KEY_PREFIX = 'cw_train_';
/** くんれんじょうで 解いたときに 実際に付いた 記録の名前の覚え（portal/training.ts）。前の部分は TRAINING_KEY_PREFIX と同じ */
export const TRAINING_LEARNED_KEY = `${TRAINING_KEY_PREFIX}learned`;
/**
 * おためし・体験（学級コードなし）の「区画の 4つの 条件」の台帳（2026-12-14。portal/townLedger.ts・training/ledgerCore.ts）。
 * 本番テストの 8わりの 日・練習した 日を 数える。**端末にだけ のこす**（サーバには 送らない・セーブに 入れない）。鍵が TRAINING_KEY_PREFIX ではじまるので
 * 学級／おためし の 入れかえの 対象（学級は サーバが 数えるので この台帳は 学級では 使わない）。
 */
export const TOWN_LEDGER_KEY = `${TRAINING_KEY_PREFIX}ledger_v1`;
/**
 * おためし・体験（学級コードなし）の 端末のスタミナ（2026-12-15。portal/trialStamina.ts・training/staminaCore.ts）。
 * くんれんじょうの 正解で たまり、出撃で へる。**端末にだけ のこす**（サーバには 送らない・セーブに 入れない）。
 * 鍵が TRAINING_KEY_PREFIX ではじまるので 学級／おためし の 入れかえの 対象（学級は サーバの スタミナを 使うので この台帳は 学級では 使わない）。
 */
export const TRIAL_STAMINA_KEY = `${TRAINING_KEY_PREFIX}stamina_v1`;
