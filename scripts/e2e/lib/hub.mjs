/**
 * ホームの 4つの 大きな ボタン（たたかう・そだてる・あつめる・なかま。2026-12-15）の 中の カードへ 行く 道具。
 * 以前は ホームに ならんでいた カード（hub-sortie・territory-card など）は ボタンの 中の 画面に ある。
 * hubTid(page, id)：その id が いま 見えなければ ホームの 大きな ボタンを 押して 中の 画面を ひらいてから その locator を かえす。
 * hub-collection（あつめる）は 大きな ボタン hub-collect が そのまま 図鑑の画面を ひらく。
 */
export const HUB_GROUP = {
  'hub-sortie': 'fight', 'territory-card': 'fight', 'patrol-card': 'fight', 'expedition-card': 'fight',
  'hub-army': 'grow', 'hub-training': 'grow', 'research-card': 'grow', 'hub-buffs': 'grow', 'hub-mercs': 'grow', 'hub-base': 'grow',
  'friend-card': 'friend', 'versus-card': 'friend',
};
export async function hubTid(page, id) {
  if (id === 'hub-collection') return page.getByTestId('hub-collect');
  const g = HUB_GROUP[id];
  if (!g) return page.getByTestId(id);
  if (await page.getByTestId(id).count()) return page.getByTestId(id);
  await page.getByTestId(`hub-${g}`).dispatchEvent('click');
  await page.getByTestId(`group-${g}`).waitFor({ timeout: 8000 });
  return page.getByTestId(id);
}
