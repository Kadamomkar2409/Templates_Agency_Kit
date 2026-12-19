import { loadConfig } from '../../config/loader.js';
import { devEmail } from '../../access/dev-identity.js';
import { resolveAccess } from '../../access/resolver.js';

const email = devEmail(process.env);
export const config = loadConfig();
export const access = resolveAccess(config, email);
