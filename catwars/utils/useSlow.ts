import { useEffect, useState } from 'react';

/** busy が ms いじょう つづいたら true（ボタンの字を「サーバと はなしちゅう…」に かえて、止まっていないと 分かるように） */
export function useSlow(busy: boolean, ms: number): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) { setSlow(false); return; }
    const t = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(t);
  }, [busy, ms]);
  return busy && slow;
}
