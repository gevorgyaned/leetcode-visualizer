import { ParseError, type Value } from './types';

/**
 * Parses a JSON-like array as LeetCode writes it: numbers, quoted strings,
 * `null`, and nested arrays. Numbers are kept as their source text.
 */
export function parseValueArray(input: string): Value[] {
  let i = 0;

  const skipWs = () => {
    while (i < input.length && /\s/.test(input[i])) i++;
  };

  const fail = (msg: string): never => {
    throw new ParseError(msg, i);
  };

  const parseValue = (): Value => {
    skipWs();
    if (i >= input.length) return fail('Unexpected end of input');
    const c = input[i];
    if (c === '[') return parseArray();
    if (c === '"') {
      const start = i++;
      while (i < input.length && input[i] !== '"') {
        if (input[i] === '\\') i++;
        i++;
      }
      if (i >= input.length) {
        i = start;
        return fail('Unterminated string');
      }
      i++;
      try {
        return JSON.parse(input.slice(start, i)) as string;
      } catch {
        i = start;
        return fail('Invalid escape or control character in string');
      }
    }
    if (input.startsWith('null', i)) {
      i += 4;
      return null;
    }
    const m = /^-?\d+(\.\d+)?([eE][+-]?\d+)?/.exec(input.slice(i));
    if (m) {
      i += m[0].length;
      return m[0];
    }
    return fail(`Unexpected character '${c}'`);
  };

  const parseArray = (): Value[] => {
    i++; // '['
    const out: Value[] = [];
    skipWs();
    if (input[i] === ']') {
      i++;
      return out;
    }
    for (;;) {
      out.push(parseValue());
      skipWs();
      if (i >= input.length) return fail('Unexpected end of input');
      if (input[i] === ',') {
        i++;
        continue;
      }
      if (input[i] === ']') {
        i++;
        return out;
      }
      return fail(`Expected ',' or ']'`);
    }
  };

  skipWs();
  if (input[i] !== '[') return fail("Input must start with '['");
  const result = parseArray();
  skipWs();
  if (i < input.length) fail('Unexpected text after the closing bracket');
  return result;
}
