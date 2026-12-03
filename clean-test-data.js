const db = require('../db');

(async function clean() {
  try {
    console.log('Cleaning smoke test users and related data...');
    // find smoke users
    const [users] = await db.pool.query("SELECT user_id, username, donor_id FROM users WHERE username IN ('smoke_user','smoke_admin')");
    if (!users.length) return console.log('No smoke users found.');
    for (const u of users) {
      console.log('Removing user', u.username, 'id', u.user_id);
      // delete receipts for user's appointments
      const [appts] = await db.pool.query('SELECT appt_id FROM appointments WHERE donor_id = ?', [u.donor_id]);
      const apptIds = appts.map(r=>r.appt_id);
      if (apptIds.length) {
        await db.pool.query('DELETE FROM tax_receipts WHERE appointment_id IN (?)', [apptIds]);
        await db.pool.query('DELETE FROM health_profiles WHERE user_id = ?', [u.user_id]);
        await db.pool.query('DELETE FROM appointments WHERE appt_id IN (?)', [apptIds]);
      }
      // delete donor record if present
      if (u.donor_id) {
        await db.pool.query('DELETE FROM donor WHERE donor_id = ?', [u.donor_id]);
      }
      // finally delete user
      await db.pool.query('DELETE FROM users WHERE user_id = ?', [u.user_id]);
      console.log('Deleted user', u.username);
    }
    console.log('Cleanup complete');
    process.exit(0);
  } catch (err) {
    console.error('Cleanup failed', err);
    process.exit(2);
  }
})();
