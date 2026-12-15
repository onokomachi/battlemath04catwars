/**
 * サーバへ 送る セーブの 圧縮（gzip＋base64）。2026-12-15。ムシカードバトルの src/save/cloudSave.ts（packGame・unpackGame）と 同じ 作り。
 *
 * 形（サーバの 表 catwars_save の data＝jsonb の オブジェクト。**表・関数の 形は かえない**。サーバは 128KB まで）：
 *   新しい形  `{ v: 2, game: base64(gzip(JSON.stringify(SaveBundle))), ver: SAVE_BUNDLE_VERSION, at: 送った 端末の 時刻 }`
 *   古い形    `{ v: 1, savedAt, stores }`（SaveBundle そのまま。いままで 送っていた形。**読みこみは どちらも**）
 * - CompressionStream が 無い 端末は 古い形で 送る（unpack は DecompressionStream が 無いと 新しい形を ほどけない＝取りこまない）。
 * - 古い版の アプリが 新しい形を 読むと v が ちがうので 取りこまない（上書きも しない。取りこみは v===1 だけ）。
 * - めやすの 大きさは 圧縮の あとで 7KB（saveBundle.ts の SAVE_BUNDLE_TARGET_BYTES）。圧縮の 前は 24KB（SAVE_BUNDLE_RAW_BYTES）。
 */
import { SAVE_BUNDLE_VERSION, type SaveBundle } from './saveBundle';

/** サーバに おく 形（v2＝圧縮／v1＝そのまま） */
export interface PackedSave { v: 2; game: string; ver: number; at: number }

async function streamToBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const canGzip = (): boolean => typeof CompressionStream !== 'undefined' && typeof Blob !== 'undefined' && typeof Response !== 'undefined';
const canGunzip = (): boolean => typeof DecompressionStream !== 'undefined' && typeof Blob !== 'undefined' && typeof Response !== 'undefined';

/** SaveBundle → サーバへ 送る 形（できれば v2＝gzip。できなければ v1＝そのまま） */
export async function packBundle(b: SaveBundle): Promise<Record<string, unknown>> {
  if (canGzip()) {
    try {
      const raw = JSON.stringify(b);
      const bytes = await streamToBytes(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip')) as ReadableStream<Uint8Array>);
      const packed: PackedSave = { v: 2, game: toBase64(bytes), ver: b.v, at: b.savedAt };
      return packed as unknown as Record<string, unknown>;
    } catch { /* v1 に もどる */ }
  }
  return b as unknown as Record<string, unknown>;
}

/**
 * サーバの 形 → SaveBundle（古い形・新しい形 どちらも）。こわれた・知らない版・ほどけない 端末は null。
 * 返す SaveBundle の v は 中身の 版（SAVE_BUNDLE_VERSION と ちがえば 呼ぶ側が 取りこまない）。
 */
export async function unpackBundle(data: unknown): Promise<SaveBundle | null> {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d.v === 2) {
    if (typeof d.game !== 'string' || !d.game || !canGunzip()) return null;
    try {
      const stream = new Blob([fromBase64(d.game) as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip')) as ReadableStream<Uint8Array>;
      const b = JSON.parse(new TextDecoder().decode(await streamToBytes(stream))) as Partial<SaveBundle>;
      if (!b || typeof b !== 'object' || b.v !== SAVE_BUNDLE_VERSION || typeof b.savedAt !== 'number' || !b.stores || typeof b.stores !== 'object') return null;
      return b as SaveBundle;
    } catch { return null; }
  }
  if (d.v === SAVE_BUNDLE_VERSION && typeof d.savedAt === 'number' && d.stores && typeof d.stores === 'object') return d as unknown as SaveBundle;
  return null;
}

/** 送る 形の 大きさ（バイト。JSON にした ときの 長さ） */
export const packedBytes = (p: unknown): number => new TextEncoder().encode(JSON.stringify(p)).length;
