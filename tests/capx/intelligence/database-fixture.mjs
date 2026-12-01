import { randomUUID } from 'node:crypto';
import { openDatabase } from '../../../scripts/capx/intelligence/preview/database.mjs';

export async function disposableDatabase(t, adminUrl) {
  const name = 'capx_test_' + randomUUID().replaceAll('-', '');
  const management = openDatabase(adminUrl);
  try {
    await management.query('CREATE DATABASE ' + name);
  } catch (error) {
    await management.close();
    throw error;
  }
  const target = new URL(adminUrl);
  target.pathname = '/' + name;
  const db = openDatabase(target.href);
  t.after(async () => {
    try {
      await db.close();
      await management.query('DROP DATABASE ' + name);
    } finally {
      await management.close();
    }
  });
  return db;
}
