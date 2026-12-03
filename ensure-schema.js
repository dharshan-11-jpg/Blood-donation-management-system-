const db = require('../db');

(async function ensure() {
  try {
    console.log('Ensuring donor table exists...');
    // create donor table if missing
    await db.pool.query(`
      CREATE TABLE IF NOT EXISTS donor (
        donor_id INT NOT NULL PRIMARY KEY AUTO_INCREMENT,
        donor_name VARCHAR(255) DEFAULT NULL,
        do_phno VARCHAR(64) DEFAULT NULL,
        do_dob DATE DEFAULT NULL,
        gender VARCHAR(16) DEFAULT NULL,
        do_add TEXT DEFAULT NULL,
        weight DECIMAL(5,2) DEFAULT NULL,
        bp VARCHAR(32) DEFAULT NULL,
        ic VARCHAR(16) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // ensure users.donor_id exists
    console.log('Checking users.donor_id column...');
    const [cols] = await db.pool.query("SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' AND COLUMN_NAME = 'donor_id'");
    if (!cols || cols.length === 0) {
      console.log('Adding donor_id column to users table...');
      await db.pool.query('ALTER TABLE users ADD COLUMN donor_id INT NULL');
    } else {
      console.log('users.donor_id already present');
    }

    console.log('Done.');
    process.exit(0);
  } catch (err) {
    console.error('Schema ensure failed:', err.message || err);
    process.exit(2);
  }
})();
