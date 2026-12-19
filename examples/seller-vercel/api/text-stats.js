import { sell, bad } from '../lib/seller.mjs';
// Example service: word, sentence and character counts for any text. Input: { "text": "..." }
// Replace the function body with your own API. Throw bad('...') for a buyer mistake: nothing is delivered or paid.
export default sell('auto', async ({ text } = {}) => {
  if (typeof text !== 'string' || !text.trim()) throw bad('send {"text":"..."}');
  if (text.length > 20000) throw bad('text is longer than 20,000 characters');
  const words = text.trim().split(/\s+/);
  return {
    characters: text.length,
    words: words.length,
    sentences: (text.match(/[.!?]+(\s|$)/g) || []).length || 1,
    readingMinutes: Math.max(1, Math.round(words.length / 230)),
    longestWord: words.reduce((a, w) => (w.length > a.length ? w : a), '')
  };
});
