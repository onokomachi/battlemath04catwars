/**
 * 「同じ ネコの ボタンを もういちど 押すと 出る」の 出す ますめの 決めかた（2026-12-15）。純粋な関数（試験 scripts/quickDeployTest.ts）。
 *
 * 出せる ますめ（`inDeployReach` の 中。呼ぶ側が わたす）のうち、**いちばん 前（敵に 近い 列）**で、**レーンの まん中に 近い ます**。
 * 同じ列に ならぶときは すでに ネコが いる ますを あとに する（かさなって 出さない）。**sim は さわらない**（置く位置を えらぶだけ。出す きまりは いつもの DEPLOY）。
 * 出せる ますが 1つも 無ければ null（呼ぶ側が いつもの 文を 出す）。
 */
export interface QCell { x: number; y: number }

export interface QuickDeployOpts {
  /** 敵が 右がわに いるか（自分の ゾーンが 左半分なら true）。いちばん前＝右に 近い 列 */
  towardRight: boolean;
  /** レーンの まん中の 行（ゾーンの 上下の まん中） */
  centerY: number;
  /** すでに ネコが いる ますめの 目印 `"x,y"` */
  occupied?: ReadonlySet<string>;
  /** 出せない ますめ（水・岩・建物など）。あれば のぞく */
  blocked?: (x: number, y: number) => boolean;
}

export function quickDeployCell(cells: readonly QCell[], o: QuickDeployOpts): QCell | null {
  let best: QCell | null = null;
  let bestKey: [number, number, number] | null = null;
  for (const c of cells) {
    if (o.blocked?.(c.x, c.y)) continue;
    const key: [number, number, number] = [
      o.towardRight ? -c.x : c.x,
      o.occupied?.has(`${c.x},${c.y}`) ? 1 : 0,
      Math.abs(c.y - o.centerY),
    ];
    if (!bestKey || key[0] < bestKey[0]
      || (key[0] === bestKey[0] && (key[1] < bestKey[1] || (key[1] === bestKey[1] && (key[2] < bestKey[2] || (key[2] === bestKey[2] && c.y < best!.y)))))) {
      best = c; bestKey = key;
    }
  }
  return best;
}

/** 出せる ますめの 並びから、敵の むき・レーンの まん中を 決める（左半分の ゾーンなら 敵は 右） */
export function laneOf(cells: readonly QCell[], gridW: number): { towardRight: boolean; centerY: number } | null {
  if (cells.length === 0) return null;
  let xs = 0, minY = Infinity, maxY = -Infinity;
  for (const c of cells) { xs += c.x; if (c.y < minY) minY = c.y; if (c.y > maxY) maxY = c.y; }
  return { towardRight: xs / cells.length < gridW / 2, centerY: (minY + maxY) / 2 };
}
