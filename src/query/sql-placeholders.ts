export interface SqlPlaceholder {
  name: string;
  start: number;
  end: number;
}

// Offsets are UTF-16 indices, with an exclusive end, suitable for String.slice.
export function tokenizePlaceholders(sql: string, onCode?: (token: string) => void): SqlPlaceholder[] {
  const tokens: SqlPlaceholder[] = [];
  const name = /[A-Za-z_][A-Za-z0-9_]*/y;
  const word = /[A-Za-z_\u0080-\uFFFF][A-Za-z0-9_$\u0080-\uFFFF]*/y;
  const dollarTag = /\$(?:[A-Za-z_\u0080-\uFFFF][A-Za-z0-9_\u0080-\uFFFF]*)?\$/y;
  let i = 0;
  function skipQuoted(quote: string, escapes: boolean) {
    i++;
    while (i < sql.length) {
      if (sql[i] === quote) {
        i++;
        if (sql[i] !== quote) return;
      } else if (escapes && sql[i] === '\\') {
        i++;
      }
      i++;
    }
    throw new Error('unterminated quoted text');
  }

  while (i < sql.length) {
    if (sql.startsWith('--', i)) {
      i += 2;
      while (i < sql.length && sql[i] !== '\n' && sql[i] !== '\r') i++;
    } else if (sql.startsWith('/*', i)) {
      let depth = 1;
      i += 2;
      while (depth && i < sql.length) {
        if (sql.startsWith('/*', i)) {
          depth++;
          i += 2;
        } else if (sql.startsWith('*/', i)) {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      if (depth) throw new Error('unterminated SQL comment');
    } else if (sql.startsWith('::', i)) {
      onCode?.('::');
      i += 2;
    } else if (sql[i] === ':') {
      onCode?.(':');
      const start = i++;
      name.lastIndex = i;
      const match = name.exec(sql);
      if (match) {
        i = name.lastIndex;
        tokens.push({ name: match[0], start, end: i });
      }
    } else if (sql[i] === "'" || sql[i] === '"') {
      onCode?.(sql[i]);
      skipQuoted(sql[i], false);
    } else if (sql[i] === '$') {
      onCode?.(sql[i]);
      if (onCode && /[0-9]/.test(sql[i + 1] ?? '')) throw new Error('use named parameters');
      dollarTag.lastIndex = i;
      const tag = dollarTag.exec(sql);
      if (!tag) {
        i++;
        continue;
      }
      const end = sql.indexOf(tag[0], dollarTag.lastIndex);
      if (end < 0) throw new Error('unterminated dollar-quoted text');
      i = end + tag[0].length;
    } else {
      word.lastIndex = i;
      const identifier = word.exec(sql);
      if (!identifier) {
        if (!/\s/.test(sql[i])) onCode?.(sql[i]);
        i++;
        continue;
      }
      onCode?.(identifier[0]);
      i = word.lastIndex;
      if (identifier[0].toLowerCase() === 'e' && sql[i] === "'") skipQuoted("'", true);
    }
  }
  return tokens;
}
