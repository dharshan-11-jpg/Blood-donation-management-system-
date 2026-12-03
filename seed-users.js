const bcrypt = require('bcrypt');
const db = require('./db');

async function seed() {
  const adminPass = 'admin123';
  const userPass = 'user123';
  const salt = 10;

  const adminHash = await bcrypt.hash(adminPass, salt);
  const userHash = await bcrypt.hash(userPass, salt);

  try {
    await db.pool.query('INSERT IGNORE INTO users (username, password_hash, role, name) VALUES (?, ?, "admin", "Admin")', ['admin', adminHash]);
    await db.pool.query('INSERT IGNORE INTO users (username, password_hash, role, name) VALUES (?, ?, "user", "User")', ['user', userHash]);
    console.log('✅ Fixed users created: admin/admin123 | user/user123');
  } catch (err) {
    console.error('Seed error:', err.message);
  } finally {
    process.exit();
  }
}

seed();
