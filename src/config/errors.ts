import type { ConfigFiles } from './schemas.js';

export function fail(file: keyof ConfigFiles, path: (string | number)[], reason: string): never {
  let location = '$';
  for (const key of path) {
    location += typeof key === 'string' && /^[A-Za-z_]\w*$/.test(key)
      ? '.' + key
      : '[' + JSON.stringify(key) + ']';
  }
  throw new Error(`${file}.json ${location}: ${reason}`);
}
