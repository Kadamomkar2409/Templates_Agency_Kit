import process from 'node:process';

process.chdir(import.meta.dirname);
await import('./dist/index.js');
