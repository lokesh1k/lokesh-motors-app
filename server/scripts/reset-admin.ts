import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { getDb } from '../db/adapter.js';
import { initializeSchema } from '../db/schema.js';
import { hashPassword } from '../auth/password.js';
import { nowIso } from '../utils/normalize.js';

async function main() {
  const db = getDb();
  await initializeSchema(db);

  const rl = readline.createInterface({ input, output });
  try {
    console.log('\n=== LOKESH MOTORS - Admin Password Recovery CLI ===');
    const username = (await rl.question('Admin Username: ')).trim().toLowerCase();
    const admin = await db.get<{ id: string; name: string; role: string }>(
      "SELECT id, name, role FROM users WHERE LOWER(username) = ? AND role = 'ADMIN'",
      [username],
    );

    if (!admin) {
      throw new Error('No ADMIN account found with that username.');
    }

    const newPassword = await rl.question('New Password (min 8 chars): ');
    if (newPassword.length < 8) {
      throw new Error('Password must be at least 8 characters.');
    }

    await db.transaction(async (tx) => {
      await tx.run(
        'UPDATE users SET password_hash = ?, failed_login_count = 0, locked_until = NULL, updated_at = ? WHERE id = ?',
        [hashPassword(newPassword), nowIso(), admin.id],
      );
      await tx.run('DELETE FROM sessions WHERE user_id = ?', [admin.id]);
    });

    console.log(`\nPassword updated and active sessions cleared for ${admin.name}.\n`);
  } finally {
    rl.close();
    await db.close();
  }
}

main().catch((err) => {
  console.error('Reset failed:', err.message);
  process.exit(1);
});
