import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export function openDatabase() {
  const directory = new URL('../data/', import.meta.url);
  mkdirSync(directory, { recursive: true });
  return new DatabaseSync(fileURLToPath(new URL('hotel.sqlite', directory)));
}
