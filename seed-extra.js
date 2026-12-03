require('dotenv').config();
const mysql = require('mysql2/promise');

async function seed() {
  const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'blooddonationdb'
  });

  try {
    console.log('Creating extended tables...');
    
    // 1. Health Profiles
    await pool.query(`CREATE TABLE IF NOT EXISTS health_profiles (
      profile_id INT AUTO_INCREMENT PRIMARY KEY, user_id INT, 
      allergies VARCHAR(255), med_history TEXT
    ) ENGINE=InnoDB`);

    // 2. Tax Receipts
    await pool.query(`CREATE TABLE IF NOT EXISTS tax_receipts (
      receipt_id INT AUTO_INCREMENT PRIMARY KEY, user_id INT, 
      amount DECIMAL(10,2), date_issued DATETIME DEFAULT CURRENT_TIMESTAMP, 
      description VARCHAR(255)
    ) ENGINE=InnoDB`);

    // 3. Hospitals
    await pool.query(`CREATE TABLE IF NOT EXISTS hospitals (
      hospital_id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100), 
      address VARCHAR(200), type VARCHAR(50), active BOOLEAN DEFAULT TRUE
    ) ENGINE=InnoDB`);

    // 4. Rewards Claims
    await pool.query(`CREATE TABLE IF NOT EXISTS rewards_claims (
      claim_id INT AUTO_INCREMENT PRIMARY KEY, user_id INT, 
      item_name VARCHAR(100), claim_date DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB`);

    // 5. Messages
    await pool.query(`CREATE TABLE IF NOT EXISTS messages (
      msg_id INT AUTO_INCREMENT PRIMARY KEY, user_id INT, 
      sender VARCHAR(50), content TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB`);

    console.log('Inserting minimum 8 dummy rows for each...');

    // Get 2 actual users to attach data to, or create dummy
    const [uRows] = await pool.query('SELECT user_id FROM users LIMIT 3');
    let u1 = uRows.length > 0 ? uRows[0].user_id : 1;
    let u2 = uRows.length > 1 ? uRows[1].user_id : u1;

    // Seeding Health Profiles
    await pool.query('DELETE FROM health_profiles');
    for(let i=1; i<=8; i++) {
       await pool.query('INSERT INTO health_profiles (user_id, allergies, med_history) VALUES (?,?,?)', [u1, i%2==0?'Penicillin':'None', 'Prior surgery 201'+i]);
    }

    // Seeding Tax Receipts
    await pool.query('DELETE FROM tax_receipts');
    for(let i=1; i<=8; i++) {
       await pool.query('INSERT INTO tax_receipts (user_id, amount, description) VALUES (?,?,?)', [u1, 50.00 * i, 'Donation Compensation Q'+(i%4+1)]);
    }

    // Seeding Hospitals
    await pool.query('DELETE FROM hospitals');
    const hNames = ['Mercy General','St. Jude Hub','City Peak Medical','Hope Clinic','Northwest Drop-in','Eastside Blood Bank','Global Care Central','Regional Trauma'];
    for(let i=0; i<8; i++) {
       await pool.query('INSERT INTO hospitals (name, address, type) VALUES (?,?,?)', [hNames[i], i+'00 Main Street', 'Drop-off Hub']);
    }

    // Seeding Rewards
    await pool.query('DELETE FROM rewards_claims');
    const items = ['T-Shirt','Coffee Mug','Movie Ticket','VIP Badge','Lunch Voucher','Backpack','Cap','Jacket'];
    for(let i=0; i<8; i++) {
       await pool.query('INSERT INTO rewards_claims (user_id, item_name) VALUES (?,?)', [u1, items[i]]);
    }

    // Seeding Messages
    await pool.query('DELETE FROM messages');
    for(let i=1; i<=8; i++) {
       let sender = i%2==0 ? 'Admin' : 'User';
       await pool.query('INSERT INTO messages (user_id, sender, content) VALUES (?,?,?)', [u1, sender, 'Routine check-in msg #'+i]);
    }

    console.log('Seed completed successfully!');
  } catch(e) {
    console.error(e);
  } finally {
    pool.end();
  }
}

seed();
