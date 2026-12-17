import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const lifetime = 24 * 60 * 60 * 1000;
const payload = z.object({ binding: z.string(), keys: z.array(z.string().nullable()), expires: z.number().int().safe() }).strict();
export class CursorSigner {
  readonly #key: string;
  constructor() {
    const secret = process.env.DBC_CURSOR_SECRET;
    if (!secret || [...secret.trim()].length < 32) throw new Error('DBC_CURSOR_SECRET must contain at least 32 characters');
    this.#key = secret;
  }
  #mac(body: string) {
    return createHmac('sha256', this.#key).update(body).digest('base64url');
  }
  issue(binding: string, keys: (string | null)[]) {
    const body = Buffer.from(JSON.stringify({ binding, keys, expires: Date.now() + lifetime })).toString('base64url');
    return body + '.' + this.#mac(body);
  }
  verify(token: string, binding: string, width: number): (string | null)[] {
    const invalid = () => new Error('Invalid cursor');
    const parts = token.split('.');
    if (parts.length !== 2) throw invalid();
    const [body, signature] = parts;
    const expected = Buffer.from(this.#mac(body));
    const supplied = Buffer.from(signature);
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) throw invalid();
    try {
      const data = payload.parse(JSON.parse(Buffer.from(body, 'base64url').toString()));
      if (data.binding !== binding || data.expires <= Date.now() || data.keys.length !== width) throw invalid();
      return data.keys;
    } catch { throw invalid(); }
  }
}
