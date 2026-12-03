require('dotenv').config();
const bcrypt = require('bcrypt');
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASS || '',
  database: process.env.DB_NAME || 'blooddonationdb'
});

async function seedDemoData() {
  const conn = await pool.getConnection();
  try {
    console.log('🌱 Seeding BloodFlow with comprehensive demo data...\n');

    // Disable foreign key checks temporarily
    await conn.query('SET FOREIGN_KEY_CHECKS=0');

    // ========================
    // SEED USERS
    // ========================
    console.log('📝 Creating demo users...');
    const salt = 10;
    
    const adminHash = await bcrypt.hash('admin123', salt);
    const userHash = await bcrypt.hash('user123', salt);
    const donorHash = await bcrypt.hash('donor123', salt);
    
    await conn.query('TRUNCATE TABLE users');
    
    const [adminResult] = await conn.query(
      `INSERT INTO users (username, password_hash, email, name, role, account_type, is_online) 
       VALUES ('admin', ?, 'admin@bloodflow.test', 'Admin User', 'admin', 'admin', TRUE)`,
      [adminHash]
    );
    const adminId = adminResult.insertId;

    const [userResult] = await conn.query(
      `INSERT INTO users (username, password_hash, email, name, role, account_type, blood_group, is_online) 
       VALUES ('patient', ?, 'patient@bloodflow.test', 'John Doe', 'user', 'patient', 'O+', TRUE)`,
      [userHash]
    );
    const userId = userResult.insertId;

    const [donorResult] = await conn.query(
      `INSERT INTO users (username, password_hash, email, name, role, account_type, blood_group, phone, gender, is_online) 
       VALUES ('donor1', ?, 'donor1@bloodflow.test', 'Sarah Smith', 'user', 'donor', 'A+', '9876543210', 'Female', TRUE)`,
      [donorHash]
    );
    const donor1Id = donorResult.insertId;

    // Additional demo users
    const donors = [];
    const donorNames = [
      { name: 'Ahmed Hassan', blood: 'B+', phone: '9876543211', gender: 'Male' },
      { name: 'Maria Garcia', blood: 'AB+', phone: '9876543212', gender: 'Female' },
      { name: 'Priya Sharma', blood: 'O+', phone: '9876543213', gender: 'Female' },
      { name: 'James Wilson', blood: 'A+', phone: '9876543214', gender: 'Male' },
      { name: 'Emma Brown', blood: 'B-', phone: '9876543215', gender: 'Female' }
    ];

    for (let i = 0; i < donorNames.length; i++) {
      const [result] = await conn.query(
        `INSERT INTO users (username, password_hash, email, name, role, account_type, blood_group, phone, gender, is_online) 
         VALUES (?, ?, ?, ?, 'user', 'donor', ?, ?, ?, TRUE)`,
        [
          `donor${i+2}`,
          donorHash,
          `donor${i+2}@bloodflow.test`,
          donorNames[i].name,
          donorNames[i].blood,
          donorNames[i].phone,
          donorNames[i].gender
        ]
      );
      donors.push(result.insertId);
    }

    console.log(`✅ Created 1 admin, 1 patient, 6 donors\n`);

    // ========================
    // SEED DONORS
    // ========================
    console.log('🩸 Creating donor profiles...');
    await conn.query('TRUNCATE TABLE donor');
    
    const donorProfiles = [
      { name: 'Sarah Smith', phone: '9876543210', dob: '1990-05-15', gender: 'Female', address: 'New York, NY', weight: 65, bp: '120/80', blood: 'A+' },
      { name: 'Ahmed Hassan', phone: '9876543211', dob: '1988-03-22', gender: 'Male', address: 'Los Angeles, CA', weight: 78, bp: '118/76', blood: 'B+' },
      { name: 'Maria Garcia', phone: '9876543212', dob: '1992-07-18', gender: 'Female', address: 'Chicago, IL', weight: 62, bp: '110/70', blood: 'AB+' },
      { name: 'Priya Sharma', phone: '9876543213', dob: '1985-11-30', gender: 'Female', address: 'Houston, TX', weight: 58, bp: '115/72', blood: 'O+' },
      { name: 'James Wilson', phone: '9876543214', dob: '1991-09-08', gender: 'Male', address: 'Phoenix, AZ', weight: 82, bp: '122/78', blood: 'A+' },
      { name: 'Emma Brown', phone: '9876543215', dob: '1993-04-12', gender: 'Female', address: 'Miami, FL', weight: 60, bp: '112/74', blood: 'B-' }
    ];

    const userDonorMap = [donor1Id, ...donors];
    for (let i = 0; i < donorProfiles.length; i++) {
      const profile = donorProfiles[i];
      const [result] = await conn.query(
        `INSERT INTO donor (donor_name, do_phno, do_dob, gender, do_add, weight, bp, ic, available_status, verified_status, last_donation_date) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Available', 'Verified', NOW() - INTERVAL 120 DAY)`,
        [profile.name, profile.phone, profile.dob, profile.gender, profile.address, profile.weight, profile.bp, profile.blood]
      );
      
      // Link user to donor
      await conn.query('UPDATE users SET donor_id = ? WHERE user_id = ?', [result.insertId, userDonorMap[i]]);
    }

    console.log(`✅ Created 6 donor profiles\n`);

    // ========================
    // SEED PATIENTS
    // ========================
    console.log('🏥 Creating patient records...');
    await conn.query('TRUNCATE TABLE patient');
    
    const patientNames = [
      { name: 'Michael Johnson', phone: '8765432101', blood: 'O+', address: '123 Main St, City' },
      { name: 'Lisa Anderson', phone: '8765432102', blood: 'A+', address: '456 Oak Ave, Town' },
      { name: 'David Lee', phone: '8765432103', blood: 'B+', address: '789 Pine Rd, Village' },
      { name: 'Jennifer White', phone: '8765432104', blood: 'AB+', address: '321 Elm St, Metro' },
      { name: 'Robert Clark', phone: '8765432105', blood: 'O-', address: '654 Maple Dr, State' }
    ];

    for (const patient of patientNames) {
      await conn.query(
        `INSERT INTO patient (pa_name, pa_phno, h_address, pa_address, blood_group) 
         VALUES (?, ?, ?, ?, ?)`,
        [patient.name, patient.phone, 'City Hospital', patient.address, patient.blood]
      );
    }

    // Link first patient to user
    await conn.query('UPDATE users SET patient_id = 1 WHERE user_id = ?', [userId]);

    console.log(`✅ Created 5 patient records\n`);

    // ========================
    // SEED BLOOD INVENTORY
    // ========================
    console.log('🩸 Creating blood inventory...');
    await conn.query('TRUNCATE TABLE blood');
    
    const bloodTypes = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
    const donors_blood = [1, 2, 3, 4, 5, 6];
    let bloodId = 1;

    for (const bloodType of bloodTypes) {
      for (let i = 0; i < 3; i++) {
        const donorIdx = Math.floor(Math.random() * donors_blood.length);
        const expiryDays = Math.floor(Math.random() * 35) + 1;
        
        await conn.query(
          `INSERT INTO blood (blood_type, donor_id, units_available, expiry_date, donation_date, status) 
           VALUES (?, ?, ?, DATE_ADD(CURDATE(), INTERVAL ? DAY), NOW() - INTERVAL 5 DAY, 'Available')`,
          [bloodType, donors_blood[donorIdx], Math.floor(Math.random() * 5) + 1, expiryDays]
        );
        bloodId++;
      }
    }

    console.log(`✅ Created blood inventory (${bloodTypes.length * 3} units)\n`);

    // ========================
    // SEED APPOINTMENTS
    // ========================
    console.log('📅 Creating appointments...');
    await conn.query('TRUNCATE TABLE appointments');
    
    for (let i = 0; i < 5; i++) {
      const donorIdx = Math.floor(Math.random() * 6) + 1;
      const daysAhead = (i + 1) * 7;
      await conn.query(
        `INSERT INTO appointments (donor_id, appt_date_time, status, admin_approved) 
         VALUES (?, NOW() + INTERVAL ? DAY, 'Scheduled', TRUE)`,
        [donorIdx, daysAhead]
      );
    }

    console.log(`✅ Created 5 appointments\n`);

    // ========================
    // SEED BLOOD REQUESTS
    // ========================
    console.log('📋 Creating blood requests...');
    await conn.query('TRUNCATE TABLE blood_requests');
    
    const requests = [
      { patient_id: 1, blood: 'O+', units: 2, urgency: 'Normal', emergency: false },
      { patient_id: 2, blood: 'A+', units: 3, urgency: 'Urgent', emergency: false },
      { patient_id: 3, blood: 'B+', units: 4, urgency: 'Critical', emergency: true },
      { patient_id: 4, blood: 'AB+', units: 2, urgency: 'Normal', emergency: false },
      { patient_id: 5, blood: 'O-', units: 1, urgency: 'Urgent', emergency: true }
    ];

    for (const req of requests) {
      await conn.query(
        `INSERT INTO blood_requests (patient_id, blood_type, units_required, urgency_level, hospital_name, hospital_address, emergency_flag, status) 
         VALUES (?, ?, ?, ?, 'City Hospital', '123 Hospital Lane, City', ?, 'Pending')`,
        [req.patient_id, req.blood, req.units, req.urgency, req.emergency ? 1 : 0]
      );
    }

    console.log(`✅ Created 5 blood requests\n`);

    // ========================
    // SEED NOTIFICATIONS
    // ========================
    console.log('🔔 Creating notifications...');
    await conn.query('TRUNCATE TABLE notifications');
    
    const notifications = [
      { user_id: userId, type: 'REQUEST', title: 'Blood Request Created', message: 'Your blood request has been submitted' },
      { user_id: donor1Id, type: 'APPOINTMENT', title: 'Appointment Scheduled', message: 'Your donation appointment is scheduled' },
      { user_id: adminId, type: 'ALERT', title: 'Low Stock Alert', message: 'Blood type O+ is running low' }
    ];

    for (const notif of notifications) {
      await conn.query(
        `INSERT INTO notifications (user_id, type, title, message, is_read) 
         VALUES (?, ?, ?, ?, FALSE)`,
        [notif.user_id, notif.type, notif.title, notif.message]
      );
    }

    console.log(`✅ Created 3 notifications\n`);

    // ========================
    // SEED HOSPITALS
    // ========================
    console.log('🏥 Creating hospitals...');
    await conn.query('TRUNCATE TABLE hospitals');
    
    const hospitals = [
      { name: 'City Hospital', address: '123 Hospital Lane', city: 'New York', phone: '555-0100' },
      { name: 'State Medical Center', address: '456 Medical Ave', city: 'Los Angeles', phone: '555-0101' },
      { name: 'Regional Health Complex', address: '789 Health St', city: 'Chicago', phone: '555-0102' }
    ];

    for (const hospital of hospitals) {
      await conn.query(
        `INSERT INTO hospitals (name, address, city, phone) 
         VALUES (?, ?, ?, ?)`,
        [hospital.name, hospital.address, hospital.city, hospital.phone]
      );
    }

    console.log(`✅ Created 3 hospitals\n`);

    // ========================
    // SEED BLOOD BANKS
    // ========================
    console.log('🏦 Creating blood banks...');
    await conn.query('TRUNCATE TABLE blood_banks');
    
    const [bankResult] = await conn.query(
      `INSERT INTO blood_banks (name, address, city, phone, email, emergency_helpline) 
       VALUES ('Central Blood Bank', 'Main Road, Central District', 'Central City', '555-BANK', 'central@bloodflow.test', '104')`
    );
    const bankId = bankResult.insertId;

    // Seed blood bank inventory
    await conn.query('TRUNCATE TABLE blood_bank_inventory');
    const inventoryData = [
      { bank_id: bankId, blood: 'O+', units: 20 },
      { bank_id: bankId, blood: 'O-', units: 8 },
      { bank_id: bankId, blood: 'A+', units: 15 },
      { bank_id: bankId, blood: 'A-', units: 6 },
      { bank_id: bankId, blood: 'B+', units: 12 },
      { bank_id: bankId, blood: 'B-', units: 5 },
      { bank_id: bankId, blood: 'AB+', units: 8 },
      { bank_id: bankId, blood: 'AB-', units: 3 }
    ];

    for (const inv of inventoryData) {
      await conn.query(
        `INSERT INTO blood_bank_inventory (bank_id, blood_type, units_available) 
         VALUES (?, ?, ?)`,
        [inv.bank_id, inv.blood, inv.units]
      );
    }

    console.log(`✅ Created 1 blood bank with complete inventory\n`);

    // ========================
    // SEED HEALTH PROFILES
    // ========================
    console.log('💊 Creating health profiles...');
    await conn.query('TRUNCATE TABLE health_profiles');
    
    for (let i = 1; i <= 3; i++) {
      await conn.query(
        `INSERT INTO health_profiles (user_id, allergies, med_history) 
         VALUES (?, ?, ?)`,
        [i, i % 2 === 0 ? 'Penicillin' : 'None', 'No significant medical history']
      );
    }

    console.log(`✅ Created 3 health profiles\n`);

    // ========================
    // SEED CAMPS
    // ========================
    console.log('🏕️  Creating donation camps...');
    await conn.query('TRUNCATE TABLE camps');
    
    const camps = [
      { name: 'Summer Blood Drive 2024', location: 'Central Park', date: '2024-06-15', status: 'Completed' },
      { name: 'Spring Campaign 2024', location: 'City Center', date: '2024-05-20', status: 'Completed' },
      { name: 'Summer Drive 2024 Phase 2', location: 'Sports Complex', date: '2024-07-10', status: 'Scheduled' }
    ];

    for (const camp of camps) {
      await conn.query(
        `INSERT INTO camps (name, location, camp_date, status, participants, units_collected) 
         VALUES (?, ?, ?, ?, ?, ?)`,
        [camp.name, camp.location, camp.date, camp.status, Math.floor(Math.random() * 50) + 20, Math.floor(Math.random() * 20) + 5]
      );
    }

    console.log(`✅ Created 3 donation camps\n`);

    // ========================
    // SEED ACTIVITY LOGS
    // ========================
    console.log('📊 Creating activity logs...');
    await conn.query('TRUNCATE TABLE activity_logs');
    
    const actions = [
      { user_id: adminId, action: 'LOGIN', details: { role: 'admin' } },
      { user_id: userId, action: 'CREATE_REQUEST', details: { blood: 'O+', units: 2 } },
      { user_id: donor1Id, action: 'BOOK_APPOINTMENT', details: { appt_id: 1 } }
    ];

    for (const log of actions) {
      await conn.query(
        `INSERT INTO activity_logs (user_id, action, details) 
         VALUES (?, ?, ?)`,
        [log.user_id, log.action, JSON.stringify(log.details)]
      );
    }

    console.log(`✅ Created activity logs\n`);

    console.log(`\n🎉 ============================================');
    console.log('✨ BloodFlow Demo Data Seeded Successfully!');
    console.log('============================================\n');
    console.log('📝 Test Accounts:');
    console.log('   Admin: admin / admin123');
    console.log('   Patient: patient / user123');
    console.log('   Donor: donor1 / donor123\n');
    console.log('🌐 Access: http://localhost:3000\n');

    // Re-enable foreign key checks
    await conn.query('SET FOREIGN_KEY_CHECKS=1');

  } catch (err) {
    console.error('❌ Seeding error:', err.message);
    throw err;
  } finally {
    conn.release();
  }
}

// Run seeding
seedDemoData()
  .then(() => {
    console.log('✅ Seeding complete!');
    process.exit(0);
  })
  .catch((err) => {
    console.error('❌ Fatal error:', err);
    process.exit(1);
  })
  .finally(() => {
    pool.end();
  });
