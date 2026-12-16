// 体験・おためしの 端末の スタミナ（cw_train_stamina_v1）を、はじめの 1回だけ どの町も まんタンに する（e2e 用）。
// 2026-12-16〜 体験でも 出撃に スタミナが 要るので、出撃を 通す e2e は これを 先に 呼ぶ。
const TOWNS = ['bignum', 'graph', 'div1', 'angle', 'suihei', 'decimal', 'div2', 'rounding', 'calcrules', 'area', 'decmuldiv', 'fraction', 'change', 'solid', 'ratio'];
export async function seedTrialStamina(ctx, n = 50) {
  await ctx.addInitScript(([towns, n]) => {
    try {
      if (localStorage.getItem('__cwStaminaSeeded')) return;
      const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
      localStorage.setItem('cw_train_stamina_v1', JSON.stringify({ v: 1, day: d, towns: Object.fromEntries(towns.map((t) => [t, n])), earned: {} }));
      localStorage.setItem('__cwStaminaSeeded', '1');
    } catch { /* */ }
  }, [TOWNS, n]);
}
