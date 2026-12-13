import React, { useMemo } from 'react';

/**
 * 日本語の文を「ことばの きれめ」で 行がえする 文字（2026-12-13。スマホ縦の問題カードの 項目名・単元名）。
 * 1字ずつ 切れて 読めなくなるのを ふせぐ：ことばの あいだに `<wbr>` を 入れ、`word-break: keep-all` で ことばの 中では 切らない。
 * 1つの ことばが 行より 長いときだけ 字の あいだで 切る（`overflow-wrap: anywhere`）。2行を こえたら「…」（`lines`）。
 * Intl.Segmenter が 無い 端末では ふつうの 文のまま。
 */
const OPEN = /[(（「『【［\[]$/;
const CLOSE = /^[)）」』】］\],、。・‥…!?！？：:％%]/;
const HIRA_SHORT = /^[ぁ-ゟー]{1,2}$/;

type Seg = { segment: string };
type SegmenterCtor = new (l: string, o: { granularity: 'word' }) => { segment(s: string): Iterable<Seg> };

/** ことばの 単位に わける（助詞・送りがな・とじかっこ は 前の ことばに くっつける） */
export function phraseParts(text: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter;
  if (!Seg || !text) return [text];
  const out: string[] = [];
  let carry = '';
  for (const { segment } of new Seg('ja', { granularity: 'word' }).segment(text)) {
    const s = carry + segment;
    carry = '';
    if (out.length && (CLOSE.test(s) || HIRA_SHORT.test(s))) { out[out.length - 1] += s; continue; }
    if (OPEN.test(s)) { carry = s; continue; }
    out.push(s);
  }
  if (carry) out.push(carry);
  return out;
}

export const PhraseText: React.FC<{ text: string; lines?: number; className?: string; style?: React.CSSProperties }> = ({ text, lines = 2, className = '', style }) => {
  const parts = useMemo(() => phraseParts(text), [text]);
  return (
    <span className={`block overflow-hidden ${className}`}
      style={{ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, wordBreak: 'keep-all', overflowWrap: 'anywhere', ...style }}>
      {parts.map((p, i) => <React.Fragment key={i}>{i > 0 && <wbr />}{p}</React.Fragment>)}
    </span>
  );
};
