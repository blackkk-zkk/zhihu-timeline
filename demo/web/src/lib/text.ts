import type { AnswerRef } from '../types';

/**
 * 回答文字的显示规则：
 * - 有观点概括（gist，AI 整理）就以它为主句，原文节选作佐证
 * - 原文节选来自接口摘要，常常截在半句话上：去掉开头和结尾不完整的半句，只留完整的句子；
 *   剩下太短时保留原样，用省略号标出截断处
 */
const END = /[。！？!?；;]/;
const ELLIPSIS = /^(…|\.{3})+|(…|\.{3})+$/g;

export function cleanExcerpt(raw: string): string {
  const text = raw.trim();
  const cutStart = /^(…|\.{3})/.test(text);
  const cutEnd = /(…|\.{3})$/.test(text);
  let s = text.replace(ELLIPSIS, '').trim();
  if (cutStart) {
    const i = s.search(END);
    if (i >= 0 && i < s.length * 0.6 && s.length - i - 1 >= 12) s = s.slice(i + 1).trim();
  }
  if (cutEnd) {
    let last = -1;
    for (let i = s.length - 1; i >= 0; i--) if (END.test(s[i])) { last = i; break; }
    if (last >= s.length * 0.4 && last + 1 >= 12) s = s.slice(0, last + 1);
    else s = `${s}…`;
  }
  s = s.replace(/^[，、；：,;:\s]+/, ''); // 裁掉半句后，开头不留孤零零的标点
  return s.length >= 10 ? s : text;
}

/** 一条回答该怎么显示：观点概括（可能没有）+ 清理过的原文节选 */
export function answerLines(a: Pick<AnswerRef, 'quote' | 'gist' | 'gistConfidence'>) {
  const gist = a.gist && a.gistConfidence !== 'low' && !a.gist.includes('不足以判断') ? a.gist : undefined;
  return { gist, excerpt: cleanExcerpt(a.quote) };
}
