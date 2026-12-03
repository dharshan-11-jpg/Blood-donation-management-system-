const mysql = require('mysql2/promise');

const DB_NAME = process.env.DB_NAME || 'blooddonationdb';

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASS || '',
  database: DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

async function ensureReady(requiredTables = ['donor','blood','patient','appointments','notifications','locations','reports_log']){
  // Verify we are connected to the expected database and required tables exist.
  const conn = await pool.getConnection();
  try{
    const [dbRow] = await conn.query('SELECT DATABASE() as db');
    const currentDb = dbRow[0] && dbRow[0].db;
    if(currentDb !== DB_NAME){
      throw new Error(`Connected to database '${currentDb}', expected '${DB_NAME}'. Update DB_NAME to point to your blooddonationdb.`);
    }

    const missing = [];
    for(const t of requiredTables){
      const [rows] = await conn.query(
        'SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = ? AND table_name = ? LIMIT 1',
        [DB_NAME, t]
      );
      if(rows.length === 0) missing.push(t);
    }
    if(missing.length) {
      console.warn('Warning: the following expected tables are missing in', DB_NAME, ':', missing.join(', '));
    }
    // ensure users table exists for auth
    const [u] = await conn.query(`
      SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = ? AND table_name = 'users' LIMIT 1
    `, [DB_NAME]);
    if(u.length === 0){
      await conn.query(`
        CREATE TABLE users (
          user_id INT AUTO_INCREMENT PRIMARY KEY,
          username VARCHAR(50) UNIQUE,
          password_hash VARCHAR(256),
          email VARCHAR(100),
          name VARCHAR(100),
          role VARCHAR(20) DEFAULT 'user',
          donor_id INT NULL,
          patient_id INT NULL,
          location_id INT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
      console.log('Created users table');
    }

    // Appointments table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS appointments (
        appt_id INT AUTO_INCREMENT PRIMARY KEY,
        donor_id INT,
        appt_date_time DATETIME NOT NULL,
        status VARCHAR(20) DEFAULT 'Scheduled',
        admin_approved BOOLEAN DEFAULT FALSE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_donor (donor_id),
        INDEX idx_date (appt_date_time)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Notifications table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        notif_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT,
        type VARCHAR(50),
        title VARCHAR(100),
        message TEXT,
        is_read BOOLEAN DEFAULT FALSE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user (user_id),
        INDEX idx_read (is_read)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Locations table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS locations (
        location_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT,
        latitude DECIMAL(10,8),
        longitude DECIMAL(11,8),
        address VARCHAR(200),
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY unique_user (user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Reports log (for analytics)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS reports_log (
        log_id INT AUTO_INCREMENT PRIMARY KEY,
        report_type VARCHAR(50),
        data JSON,
        generated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    return { ok: true, missing };
  } finally{
    conn.release();
  }
}

module.exports = { pool, ensureReady };
