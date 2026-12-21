/**
 * 案内役「スケにゃん」の チュートリアルの 中身（2026-12-09 先生と決めた。2026-12-14 に 名前と 絵を「サクにゃん」から 差しかえた）。
 *
 * - 案内役は ネコ軍団 近接系1段目と 同じ ネコ「スケにゃん」（赤い バンダナ・オレンジの トラネコ）。
 *   設定：月の ストリートを スケボーで すべる ネコ・クルーの リーダー。はじめて 来た 子に 戦いかたを おしえる 先ぱい。一人称は「ぼく」。
 *   名前は オリジナル。実在・他社の キャラの 名前は 使わない。
 * - 1つの画面に 3〜6こま。子どもが その画面に **はじめて来たとき** 自動で出る。「とばす」が おせる。あとから「？」ボタンで 何度でも 見られる。
 *   見たかどうかは 端末にだけ 覚える（guide/seen.ts・鍵は portal/saveKeys.ts の SAVE_KEYS.guide）。サーバには 送らない。
 * - `target` は 光る枠で 示す場所＝画面の部品に つけた `data-guide="名前"`。見つからなければ 枠なしで 文だけ 出す。
 * - 数・きまりを 書き写している文は docs/REBUILD_SPEC.md と 同じ（変えたら ここも 直す）。
 * - 絵は 先生の 4まい（`public/assets/guide/sukenyan-{smile,idea,hmm,serious}.webp`。320×320・透明背景・胸から上。`scripts/import-pop-sprites.mjs`）。
 *   読めないときは むかしの 手書き SVG（`sakunyan-<顔>.svg`。消さない）。docs/ART_LIST.md。smile は 先生の 4まいめ（`sukenyan-smile-2.webp`・手を ふる にっこり。2026-12-14）。古い `sukenyan-smile.webp`（serious と 同じ絵）は 残してある（使わない）。
 */

export const GUIDE_NAME = 'スケにゃん';

export type GuideId = 'welcome' | 'sortie' | 'base' | 'formation' | 'army' | 'collect' | 'expedition' | 'friend' | 'versus' | 'training';
export type GuideFace = 'smile' | 'idea' | 'hmm' | 'serious';

export interface GuideStep {
  face: GuideFace;
  text: string;
  /** 光る枠で 示す場所（画面の部品の data-guide） */
  target?: string;
}
export interface GuideDef {
  id: GuideId;
  /** 「？」ボタンの 名前・先頭の見出し */
  title: string;
  steps: GuideStep[];
}

/** 絵の 置き場（.webp が あれば それ・読めないときは むかしの 手書き .svg）。差しかえは 同じ名前で 上書きせず、新しい名前で 足して ここを 書きかえる */
export const GUIDE_ART_BASE = '/assets/guide/sukenyan';
/** むかしの 案内役「サクにゃん」の 手書き SVG（読めないときの 控え。消さない） */
export const GUIDE_ART_FALLBACK_BASE = '/assets/guide/sakunyan';
/** にっこりだけ 先生の 4まいめ（手を ふる 絵。2026-12-14）。同じ名前で 上書きせず 新しい名前 `smile-2` で 足した。ほかの 顔は 今のまま */
const ART_FILE: Record<GuideFace, string> = { smile: 'smile-2', idea: 'idea', hmm: 'hmm', serious: 'serious' };
export const guideArt = (face: GuideFace): string[] => [`${GUIDE_ART_BASE}-${ART_FILE[face]}.webp`, `${GUIDE_ART_FALLBACK_BASE}-${face}.svg`];

export const GUIDES: Record<GuideId, GuideDef> = {
  // はじめての あんない（2026-12-17）：タイトルの GAME START → ホームの はじめての 1回だけ 自動（index.tsx の Root）。ホームの「？」で 何度でも。
  // 自己紹介 → ゲームの あらまし → ストーリー → ホームの 説明（「つぎに やること」と 4つの ボタンを 1つずつ 光らせて 指す）。
  welcome: {
    id: 'welcome', title: 'はじめての あんない',
    steps: [
      { face: 'smile', text: 'ぼくは スケにゃん！ 月の ストリートを スケボーで すべる ネコ・クルーの リーダーだよ。CAT-WARS へ ようこそ！ ぼくが あんないするね。' },
      { face: 'idea', text: 'このゲームは、問題を とくと ⚡ が たまって、⚡ で ネコを 出して 戦うんだ。とかないと ⚡ は たまらないよ。まちがえても だいじょうぶ！' },
      { face: 'serious', text: '月のはずれに、ガラクタから 生まれた ロボネコの ノラボットたいが 基地を つくったんだ。ボスは 銀河の こうてい クロマント。ネコぐんだんで 銀河に へいわを とりもどそう！' },
      { face: 'idea', target: 'home-next', text: 'ここが「つぎに やること」。まよったら ここを おそう。いまの きみに いちばん おすすめの ことを おしえてくれるよ。' },
      { face: 'smile', target: 'hub-fight', text: '「たたかう」は 出撃して 章を すすめたり、月の ちずで 区画を とったり、パトロールを したりする ところ。' },
      { face: 'idea', target: 'hub-grow', text: '「そだてる」は ネコを 強くしたり、基地を つくったり、研究したりする ところ。くんれんじょうで スタミナも ためられるよ。' },
      { face: 'idea', target: 'hub-collect', text: '「あつめる」は 図鑑・バッジ・シールの ところ。まちがえずに とくと どんどん ふえていくよ。' },
      { face: 'smile', target: 'hub-friend', text: '「なかま」は 同じクラスの なかまの 基地に せめこんだり、友だちと 対戦したり する ところだよ。' },
      { face: 'smile', text: 'まずは「つぎに やること」から はじめよう！ わからなく なったら、上の「？」を おすと もういちど あんないするよ。' },
    ],
  },
  sortie: {
    id: 'sortie', title: '戦いかた',
    steps: [
      { face: 'smile', text: 'ぼくは スケにゃん！ 月の ストリートを スケボーで すべる ネコ・クルーの リーダーだよ。ネコぐんだんの 戦いかたを おしえるね。' },
      { face: 'idea', target: 'cards', text: 'まず この 問題カードを 1まい えらんで といてみよう。まちがえずに とけると ⚡ エナジーが もらえるよ。' },
      { face: 'idea', target: 'energy', text: '⚡ は ネコを 出す ちから。じかんが たっても ふえないよ。問題を とくと ふえるんだ。といている あいだは 戦いが とまるから あわてなくて いいよ。' },
      { face: 'smile', target: 'hotbar', text: '⚡ が たまったら、ここで ネコを えらぼう。えらんだら 戦場の 水色の ところを タップすると ネコが 出るよ。同じ ネコを もういちど おすと、前の まん中に すぐ 出るよ。' },
      { face: 'serious', target: 'field', text: 'ネコを 出せるのは コアと キャンプの まわり（水色の ところ）だけ。キャンプを おくと 出せる ばしょが ひろがるよ。' },
      { face: 'hmm', target: 'cards', text: 'むずかしくて とけないときは、カードを ひらいて「べつの もんだい」を おそう。てきが すこし でるけど、なんども おせるよ。まちがいには ならないから あんしんしてね。' },
    ],
  },
  base: {
    id: 'base', title: '基地づくり',
    steps: [
      { face: 'smile', text: 'ここは 基地づくり。ネコたちを まもる 施設を ならべよう！' },
      { face: 'idea', target: 'base-shop', text: '施設は 💠クレジットで 買って、レベルも 上げられるよ。いちど 買った 施設は ずっと のこるんだ。' },
      { face: 'idea', target: 'base-field', text: '買った 施設を ここに おこう。コアは 負けたら おわりの いちばん たいせつな 施設。奥に おいてね。' },
      { face: 'serious', text: 'キャンプを おくと、ネコを 出せる ばしょが キャンプの まわりにも ふえるよ。まえに 出したい ときは キャンプを 前に おこう。' },
      { face: 'idea', text: '電撃トラップは 敵が ちかづくと とびだすよ。しばらく たたかうと 地面に もぐって じゅうでんして、なんども とびだすんだ。' },
      { face: 'hmm', text: 'きょう 動かせる 施設の 数には 上限が あるよ。まちがえずに 問題を とくほど ふえるから、がんばろう！' },
    ],
  },
  formation: {
    id: 'formation', title: 'ネコ部隊の5枠',
    steps: [
      { face: 'smile', text: 'ここで 出撃する ネコを えらぶよ。つれていけるのは 5しゅるいまで！' },
      { face: 'idea', target: 'formation-slots', text: 'この 5つの わくに 入っている ネコだけ 戦いで 出せるよ。ネコを タップして えらんだり かえたり してみよう。' },
      { face: 'serious', target: 'formation-enemy', text: 'てきの とくちょうを 見て ネコを えらぼう。空を とぶ 敵には 遠距離や 魔法が とどくよ。' },
      { face: 'smile', text: 'まだ 出せない ネコは 🔒。兵舎を 買ったり、なかまを よぶと ふえるよ。えらべたら「つぎへ」を おそう！' },
    ],
  },
  army: {
    id: 'army', title: 'ネコ部隊',
    steps: [
      { face: 'smile', text: 'ここは ネコ部隊。ネコたちを 育てる ところだよ。' },
      { face: 'idea', text: 'ネコは 戦いに 出ると レベルが 上がって 強くなるよ。ネコごとに むすびついた 単元の 問題を まちがえずに とくと、レベルの 上限が 上がるんだ。' },
      { face: 'idea', text: 'かけらを あつめると スキルが 開くよ。スキルは いつも 効く 強い ちからだよ。' },
      { face: 'serious', text: '出撃に つれていく 5しゅるいは 出撃のときに えらぶよ。ここでは 育てかたを 見られるよ。' },
    ],
  },
  collect: {
    id: 'collect', title: 'あつめる',
    steps: [
      { face: 'smile', text: 'ここは あつめる ところ！ 図鑑・バッジ・シールが あるよ。' },
      { face: 'idea', text: '問題を まちがえずに とくと バッジが とれて、シールコインが たまるよ。はやさや 勝った数は かんけい ないよ。' },
      { face: 'idea', text: 'シールコインで カプセルを まわすと シールが 出るよ。出やすさは 画面に 出ているし、10回に 1回は レアいじょうが かくていするよ。' },
      { face: 'smile', text: 'ぜんぶ そろえなくても だいじょうぶ。すきな シールや 称号で 基地を かざろう！' },
    ],
  },
  expedition: {
    id: 'expedition', title: '週がわりの遠征',
    steps: [
      { face: 'smile', text: '遠征は 毎週 月曜に かわる とくべつな 戦い！ 戦場も 敵も ルールも みんな 同じだよ。' },
      { face: 'idea', target: 'expedition-rule', text: '今週の ルールは これ。ルールを 読んで、どの ネコを つれていくか 考えよう。' },
      { face: 'idea', target: 'expedition-goal', text: 'クラスの みんなで 星を あつめて 目標を めざすよ。ほかの子の 星や じゅんいは 出ないから あんしんしてね。' },
      { face: 'serious', text: '星は 勝ったうえで まちがえずに とけた わりあいで きまるよ。まけても ネコは 育つよ！' },
    ],
  },
  friend: {
    id: 'friend', title: 'なかまの基地',
    steps: [
      { face: 'smile', text: 'ここは なかまの 基地。同じクラスの なかまが つくった 基地に せめこむよ！' },
      { face: 'serious', text: '守っているのは コンピュータ。だれの 基地かは 出ないし、せめたことは あいてに つたわらないよ。' },
      { face: 'idea', target: 'friend-targets', text: 'A・B・C の どれかを えらんで「せめる」を おそう。毎日 かわるよ。' },
      { face: 'idea', text: 'その日 はじめて 勝つと 💠が もらえるよ。自分の 基地も 陣地づくりで くふうして ならべてみよう！' },
    ],
  },
  versus: {
    id: 'versus', title: '対戦',
    steps: [
      { face: 'smile', text: '対戦は 同じクラスの 友だちと その場で たたかうよ！ ひとりで れんしゅうも できるよ。' },
      { face: 'idea', text: 'ラウンドは「とく → おく → みる」の 3つ。これを 3回 くりかえすよ。' },
      { face: 'idea', text: 'まず 問題を とくよ。まちがえずに とけた ぶんだけ ⚡ が もらえるよ。はやく とけても トクは しないよ。' },
      { face: 'hmm', text: '「べつの もんだい」を おすと 問題を かえられるけど、その カードの ⚡ が 20% へるよ。' },
      { face: 'serious', text: '⚡ で ネコを コアの まわりに おいて、2人の おきかたを あわせて たたかいを 見るよ。勝ち負けは 残らないから きがるに ちょうせんしてね！ 同じ ネコの 札を 2回 おすと、いちばん 前に おけるよ。' },
    ],
  },
  training: {
    id: 'training', title: 'くんれんじょう',
    steps: [
      { face: 'smile', text: 'ここは くんれんじょう！ 単元アプリと おなじ もんだいを といて、出撃に つかう スタミナを ためよう。' },
      { face: 'idea', target: 'training-stamina', text: 'これが スタミナ。町ごとの スタミナと、どの町でも つかえる 共通スタミナが あるよ。出撃の たびに つかうんだ。' },
      { face: 'idea', target: 'training-units', text: '単元を えらぼう。先生が ひらいている 単元だけ 出るよ。えらんだ 単元の 町の スタミナが たまるんだ。' },
      { face: 'serious', text: 'まちがえずに とけると スタミナが たまるよ。1つの もんだいで ためられる 数には 1日の 上限が あるから、ほかの もんだいも といてみよう。' },
      { face: 'hmm', text: 'まちがえても だいじょうぶ。ヒントを見て さいごまで とけば きろくは のこるよ。スタミナは まちがえずに とけた ときだけ たまるよ。' },
      { face: 'smile', text: 'ここで といた きろくは、単元アプリで といたときと おなじように 先生に とどくよ。ためたら 出撃へ！' },
    ],
  },
};
