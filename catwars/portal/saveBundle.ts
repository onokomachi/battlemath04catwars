/**
 * CAT-WARS の セーブを 1つの JSON に まとめる・もどす・大きさを測る（CW-5a・2026-11-16）。
 *
 * サーバの表 `catwars_save` に入れる（CW-5b。送る・取りこむのは portal/saveSync.ts。kit の saveCatwarsSave／loadCatwarsSave）。
 * - まとめるのは portal/saveKeys.ts の ストア ぜんぶ（鍵と同じ名前。ストアを足したら STORES にも足す＝型で止まる）。
 * - 中身は 各ストアの persist が localStorage に書くものと同じ（partialize のあと・関数はぬく）。収集は exportSave／importSave。
 * - もどすときは 各ストアの merge（こわれた値を すてる）を通す。収集は sanitizeSave。
 * 大きさの めやす（2026-12-15。サーバへは gzip＋base64 に 圧縮して 送る＝portal/saveCodec.ts）：
 *   **送る形（圧縮の あと）で 7KB（SAVE_BUNDLE_TARGET_BYTES）**／圧縮の 前の 中身（measureBundle）は 24KB（SAVE_BUNDLE_RAW_BYTES）。サーバは 128KB まで。
 *   前は 圧縮なしで 7KB だった（4週間・15単元）。いちばん 大きい 想定（全項目・全区画・個体30匹・伝説6体）でも 圧縮の あとで 7KB に 入る（npm run test:portal の [8]）。
 * 送れていない記録（SAVE_KEYS.outbox）は入れない（STORE_IDS だけ）。
 */
import type { StoreApi } from 'zustand';
import { STORE_IDS, type SaveStoreId } from './saveKeys';
import { usePlayerStore } from '../store/usePlayerStore';
import { useProgressStore } from '../store/useProgressStore';
import { useArmyStore } from '../store/useArmyStore';
import { useBaseStore } from '../store/useBaseStore';
import { useCampaignStore } from '../store/useCampaignStore';
import { useStudyStore } from '../store/useStudyStore';
import { useReviewStore } from '../store/useReviewStore';
import { useSkillStore } from '../store/useSkillStore';
import { useCollectionStore } from '../store/useCollectionStore';
import { useExpeditionStore } from '../store/useExpeditionStore';
import { useFriendStore } from '../store/useFriendStore';
import { useTerritoryStore } from '../store/useTerritoryStore';
import { useIndividualStore } from '../store/useIndividualStore';
import { useResearchStore } from '../store/useResearchStore';
import { useLegendStore } from '../store/useLegendStore';
import { usePatrolStore } from '../store/usePatrolStore';

export const SAVE_BUNDLE_VERSION = 1;
/**
 * めやす。**送る形（gzip＋base64 の あと。portal/saveCodec.ts の packBundle）で 7KB**。CW-5b で 6KB → CW-6a で 7KB（遠征・15単元）→ 2026-12-15 から 圧縮の あとで 7KB
 * （圧縮の 前の 中身は SAVE_BUNDLE_RAW_BYTES）。これを こえたら 何が大きいかを 見る。
 */
export const SAVE_BUNDLE_TARGET_BYTES = 7 * 1024;
/** 圧縮の 前の 中身（JSON）の めやす。4週間・全章・全区画・個体30匹・全項目で 入る おおきさ（圧縮の あとの めやすが 守れなくなる 前ぶれを 見る） */
export const SAVE_BUNDLE_RAW_BYTES = 24 * 1024;

interface PersistApi {
  getOptions: () => { name?: string; partialize?: (s: unknown) => unknown; merge?: (p: unknown, c: unknown) => unknown };
}
type PersistedStore = StoreApi<unknown> & { persist: PersistApi };

/** ストアの id → ストア（SAVE_KEYS と同じ id。足りないと 型で止まる） */
export const STORES: Record<SaveStoreId, PersistedStore> = {
  player: usePlayerStore as unknown as PersistedStore,
  progress: useProgressStore as unknown as PersistedStore,
  army: useArmyStore as unknown as PersistedStore,
  base: useBaseStore as unknown as PersistedStore,
  campaign: useCampaignStore as unknown as PersistedStore,
  study: useStudyStore as unknown as PersistedStore,
  review: useReviewStore as unknown as PersistedStore,
  skillsSeen: useSkillStore as unknown as PersistedStore,
  collection: useCollectionStore as unknown as PersistedStore,
  expedition: useExpeditionStore as unknown as PersistedStore,
  friend: useFriendStore as unknown as PersistedStore,
  territory: useTerritoryStore as unknown as PersistedStore,
  individuals: useIndividualStore as unknown as PersistedStore,
  research: useResearchStore as unknown as PersistedStore,
  legends: useLegendStore as unknown as PersistedStore,
  patrol: usePatrolStore as unknown as PersistedStore,
};

export interface SaveBundle {
  v: number;
  savedAt: number;
  stores: Partial<Record<SaveStoreId, unknown>>;
}

const plain = (x: unknown): unknown => JSON.parse(JSON.stringify(x ?? null));

function exportOne(id: SaveStoreId): unknown {
  if (id === 'collection') return useCollectionStore.getState().exportSave();
  const st = STORES[id];
  const opt = st.persist.getOptions();
  const s = st.getState();
  return plain(opt.partialize ? opt.partialize(s) : s);
}

/** いまの セーブを 1つに まとめる */
export function exportBundle(now = Date.now()): SaveBundle {
  const stores: SaveBundle['stores'] = {};
  for (const id of STORE_IDS) stores[id] = exportOne(id);
  return { v: SAVE_BUNDLE_VERSION, savedAt: now, stores };
}

/** まとめた セーブを もどす（知らない ストア・こわれた値は すてる）。もどせたら true */
export function importBundle(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const b = raw as Partial<SaveBundle>;
  if (b.v !== SAVE_BUNDLE_VERSION || !b.stores || typeof b.stores !== 'object') return false;
  for (const id of STORE_IDS) {
    const data = (b.stores as Record<string, unknown>)[id];
    if (data === undefined || data === null || typeof data !== 'object') continue;
    if (id === 'collection') { useCollectionStore.getState().importSave(data); continue; }
    const st = STORES[id];
    const opt = st.persist.getOptions();
    const cur = st.getState() as Record<string, unknown>;
    const next = opt.merge ? opt.merge(data, cur) : { ...cur, ...(data as Record<string, unknown>) };
    st.setState(next as never, true as never);
  }
  return true;
}

const bytes = (x: unknown): number => new TextEncoder().encode(JSON.stringify(x)).length;

/** 大きさ（ぜんぶ と ストアごと。バイト） */
export function measureBundle(b: SaveBundle): { total: number; byStore: Record<string, number> } {
  const byStore: Record<string, number> = {};
  for (const [id, v] of Object.entries(b.stores)) byStore[id] = bytes(v);
  return { total: bytes(b), byStore };
}
