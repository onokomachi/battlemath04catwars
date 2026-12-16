/**
 * 動画の 置き場（共通の learning-media）。**動画は このリポジトリの public/ に 入れない**（直すたびに 保存されて Vercel の容量を使う）。
 * 置き場の ファイルは 上書きしない（変えるときは 新しい名前で足して PopVideo の name を かえる）。
 * 先生が 動画を あとから 置く。無くても 今までどおり 動く（PopVideo は 読めなければ 何も 出さない）。
 */
export const MEDIA_BASE = 'https://learning-media-snowy.vercel.app/videos/catwars';

/** 動画の名前（置き場の `<name>.webm`（先）→ `<name>.mp4`） */
/** `opening2`＝オープニング（1st・2nd をつないだ 17.8秒・720p・音つき。2026-12-16。古い `opening` は 置き場に のこす） */
/** `title-loop`＝タイトル画面の ループ（10秒・音なし。2026-12-16） */
export type PopVideoName = 'home-loop' | 'opening' | 'opening2' | 'title-loop' | 'sortie' | 'victory' | 'evolve' | 'capsule-open' | 'guide-hello';

export const popVideoUrls = (name: PopVideoName): { webm: string; mp4: string } => ({
  webm: `${MEDIA_BASE}/${name}.webm`,
  mp4: `${MEDIA_BASE}/${name}.mp4`,
});
