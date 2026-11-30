import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { getDb } from '../db/adapter.js';
import { initializeSchema } from '../db/schema.js';
import { generateRecoveryKey, hashPassword, hashRecoveryKey } from '../auth/password.js';
import { nowIso } from '../utils/normalize.js';
import { ADMIN_PERMISSIONS } from '../utils/validation.js';

async function main() {
  const db = getDb();
  await initializeSchema(db);

  const existing = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
  if (Number(existing?.cnt ?? 0) > 0) {
    console.error('An administrator account already exists. Use npm run reset-admin if you need to recover access.');
    await db.close();
    process.exit(1);
  }

  const rl = readline.createInterface({ input, output });
  try {
    console.log('\n=== LOKESH MOTORS - Private Initial Admin Setup ===');
    const shopName = (await rl.question('Shop Name [LOKESH MOTORS]: ')).trim() || 'LOKESH MOTORS';
    const name = (await rl.question('Admin Full Name: ')).trim();
    const username = (await rl.question('Admin Username: ')).trim().toLowerCase();
    const mobile = (await rl.question('Admin Mobile (optional): ')).trim();
    const email = (await rl.question('Admin Email (optional): ')).trim();
    const password = await rl.question('Admin Password (min 8 chars): ');

    if (name.length < 2 || username.length < 3 || password.length < 8) {
      throw new Error('Name (>=2 chars), username (>=3 chars), and password (>=8 chars) are required.');
    }

    const adminId = crypto.randomUUID();
    const recoveryKey = generateRecoveryKey();
    const now = nowIso();

    await db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO users (
          id, name, username, email, mobile, role, permissions_json, password_hash,
          must_change_password, is_active, recovery_key_hash, failed_login_count,
          locked_until, last_login_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'ADMIN', ?, ?, 0, 1, ?, 0, NULL, NULL, ?, ?)`,
        [
          adminId,
          name,
          username,
          email,
          mobile,
          JSON.stringify(ADMIN_PERMISSIONS),
          hashPassword(password),
          hashRecoveryKey(recoveryKey),
          now,
          now,
        ],
      );

      await tx.run(
        'UPDATE shop_settings SET shop_name = ?, upi_payee_name = ?, updated_at = ?, updated_by = ? WHERE id = ?',
        [shopName, shopName, now, adminId, 'default'],
      );
    });

    console.log('\nAdmin account created successfully.');
    console.log(`Recovery Key (save privately — shown only once): ${recoveryKey}\n`);
  } finally {
    rl.close();
    await db.close();
  }
}

main().catch((err) => {
  console.error('Setup failed:', err.message);
  process.exit(1);
});
