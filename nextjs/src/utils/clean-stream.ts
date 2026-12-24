const OPENING = /^\s*(?:```(?:md|markdown)|<md>)[ \t]*\n?/;
const CLOSING = /\n?(?:```|<\/md>)\s*$/;
const HEAD = 24;
const TAIL = 16;

/**
 * Removes the ```md wrapper the AI adds, wherever the chunks are cut, and
 * always returns the whole text, also when the answer is very short.
 */
export async function* removeWrapper(
  chunks: AsyncIterable<string>,
): AsyncGenerator<string> {
  let buffer = "";
  let started = false;
  let wrapped = false;

  for await (const chunk of chunks) {
    buffer += chunk;
    if (!started) {
      if (buffer.length < HEAD) continue;
      started = true;
      wrapped = OPENING.test(buffer);
      buffer = buffer.replace(OPENING, "");
    }
    // Keep the end back, because it may be the closing wrapper.
    if (buffer.length > TAIL) {
      yield buffer.slice(0, -TAIL);
      buffer = buffer.slice(-TAIL);
    }
  }
  if (!started) {
    wrapped = OPENING.test(buffer);
    buffer = buffer.replace(OPENING, "");
  }
  if (wrapped) buffer = buffer.replace(CLOSING, "");
  if (buffer) yield buffer;
}
