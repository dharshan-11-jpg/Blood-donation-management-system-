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

async function ensureCompleteSchema() {
  const conn = await pool.getConnection();
  try {
    console.log('🔧 Initializing complete BloodFlow database schema...');
    
    // Verify database
    const [dbRow] = await conn.query('SELECT DATABASE() as db');
    const currentDb = dbRow[0]?.db;
    if (currentDb !== DB_NAME) {
      throw new Error(`Connected to '${currentDb}', expected '${DB_NAME}'`);
    }

    // ========================
    // CORE TABLES
    // ========================

    // Users Table (enhanced)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS users (
        user_id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(50) UNIQUE NOT NULL,
        password_hash VARCHAR(256) NOT NULL,
        email VARCHAR(100) UNIQUE,
        name VARCHAR(100),
        role VARCHAR(20) DEFAULT 'user',
        donor_id INT NULL,
        patient_id INT NULL,
        location_id INT NULL,
        phone VARCHAR(30),
        age INT,
        gender VARCHAR(20),
        blood_group VARCHAR(5),
        photo_url VARCHAR(255),
        account_type VARCHAR(20) DEFAULT 'both',
        email_verified BOOLEAN DEFAULT FALSE,
        verification_code VARCHAR(12),
        verification_expiry DATETIME,
        dark_mode BOOLEAN DEFAULT FALSE,
        preferred_language VARCHAR(20) DEFAULT 'en',
        privacy_level VARCHAR(20) DEFAULT 'standard',
        status VARCHAR(20) DEFAULT 'Active',
        is_online BOOLEAN DEFAULT FALSE,
        last_seen DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_username (username),
        INDEX idx_email (email),
        INDEX idx_role (role),
        INDEX idx_status (status),
        INDEX idx_donor_id (donor_id),
        INDEX idx_patient_id (patient_id),
        INDEX idx_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Donor Table (enhanced)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS donor (
        donor_id INT AUTO_INCREMENT PRIMARY KEY,
        donor_name VARCHAR(100),
        do_phno VARCHAR(20),
        do_dob DATE,
        gender VARCHAR(20),
        do_add VARCHAR(200),
        weight INT,
        bp VARCHAR(10),
        ic VARCHAR(5),
        doctor_id INT,
        available_status VARCHAR(20) DEFAULT 'Available',
        verified_status VARCHAR(20) DEFAULT 'Pending',
        last_donation_date DATETIME,
        latitude DECIMAL(10,8),
        longitude DECIMAL(11,8),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_blood_group (ic),
        INDEX idx_status (available_status),
        INDEX idx_verified (verified_status),
        INDEX idx_location (latitude, longitude)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Patient Table (enhanced)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS patient (
        patient_id INT AUTO_INCREMENT PRIMARY KEY,
        pa_name VARCHAR(100),
        pa_phno VARCHAR(20),
        h_address VARCHAR(200),
        pa_address VARCHAR(200),
        emergency_contact VARCHAR(30),
        blood_group VARCHAR(5),
        medical_condition TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_blood_group (blood_group),
        INDEX idx_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Blood Table (enhanced)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS blood (
        blood_id INT AUTO_INCREMENT PRIMARY KEY,
        blood_type VARCHAR(5),
        donor_id INT,
        bloodb_id VARCHAR(50),
        expiry_date DATE,
        units_available INT DEFAULT 1,
        donation_date DATETIME,
        storage_location VARCHAR(100),
        status VARCHAR(20) DEFAULT 'Available',
        quality_score INT,
        tested_by INT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_blood_type (blood_type),
        INDEX idx_donor (donor_id),
        INDEX idx_expiry (expiry_date),
        INDEX idx_status (status),
        INDEX idx_available (units_available),
        FOREIGN KEY (donor_id) REFERENCES donor(donor_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // ========================
    // APPOINTMENT & REQUEST TABLES
    // ========================

    // Appointments
    await conn.query(`
      CREATE TABLE IF NOT EXISTS appointments (
        appt_id INT AUTO_INCREMENT PRIMARY KEY,
        donor_id INT,
        appt_date_time DATETIME NOT NULL,
        status VARCHAR(20) DEFAULT 'Pending',
        admin_approved BOOLEAN DEFAULT FALSE,
        reviewed_at DATETIME,
        reviewed_by INT,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_donor (donor_id),
        INDEX idx_date (appt_date_time),
        INDEX idx_status (status),
        FOREIGN KEY (donor_id) REFERENCES donor(donor_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Blood Requests
    await conn.query(`
      CREATE TABLE IF NOT EXISTS blood_requests (
        request_id INT AUTO_INCREMENT PRIMARY KEY,
        patient_id INT,
        blood_type VARCHAR(5),
        units_required INT,
        urgency_level VARCHAR(20) DEFAULT 'Normal',
        status VARCHAR(20) DEFAULT 'Pending',
        hospital_name VARCHAR(160),
        hospital_address VARCHAR(220),
        contact_phone VARCHAR(30),
        notes TEXT,
        emergency_flag BOOLEAN DEFAULT FALSE,
        allocated_blood VARCHAR(255),
        requested_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        processed_at DATETIME,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_status (status),
        INDEX idx_blood_type (blood_type),
        INDEX idx_urgency (urgency_level),
        INDEX idx_emergency (emergency_flag),
        INDEX idx_patient (patient_id),
        INDEX idx_requested (requested_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Request Matches
    await conn.query(`
      CREATE TABLE IF NOT EXISTS request_matches (
        match_id INT AUTO_INCREMENT PRIMARY KEY,
        request_id INT NOT NULL,
        donor_id INT NOT NULL,
        compatibility_score INT DEFAULT 0,
        distance_km DECIMAL(8,2) DEFAULT 0,
        status VARCHAR(30) DEFAULT 'Suggested',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_request (request_id),
        INDEX idx_donor (donor_id),
        INDEX idx_score (compatibility_score),
        FOREIGN KEY (request_id) REFERENCES blood_requests(request_id),
        FOREIGN KEY (donor_id) REFERENCES donor(donor_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // ========================
    // NOTIFICATION & COMMUNICATION
    // ========================

    // Notifications
    await conn.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        notif_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT,
        type VARCHAR(50),
        title VARCHAR(100),
        message TEXT,
        is_read BOOLEAN DEFAULT FALSE,
        action_url VARCHAR(255),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user (user_id),
        INDEX idx_read (is_read),
        INDEX idx_type (type),
        FOREIGN KEY (user_id) REFERENCES users(user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Messages
    await conn.query(`
      CREATE TABLE IF NOT EXISTS messages (
        message_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT,
        sender VARCHAR(30),
        content TEXT,
        target_user_id INT,
        request_id INT,
        is_read BOOLEAN DEFAULT FALSE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user (user_id),
        INDEX idx_target (target_user_id),
        INDEX idx_read (is_read),
        INDEX idx_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // ========================
    // LOCATION & INVENTORY
    // ========================

    // Locations
    await conn.query(`
      CREATE TABLE IF NOT EXISTS locations (
        location_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT,
        latitude DECIMAL(10,8),
        longitude DECIMAL(11,8),
        address VARCHAR(200),
        city VARCHAR(100),
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY unique_user (user_id),
        INDEX idx_coordinates (latitude, longitude),
        FOREIGN KEY (user_id) REFERENCES users(user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Blood Banks
    await conn.query(`
      CREATE TABLE IF NOT EXISTS blood_banks (
        bank_id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120),
        address VARCHAR(220),
        city VARCHAR(120),
        phone VARCHAR(30),
        email VARCHAR(120),
        latitude DECIMAL(10,8),
        longitude DECIMAL(11,8),
        emergency_helpline VARCHAR(30),
        manager_name VARCHAR(100),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_city (city),
        INDEX idx_coordinates (latitude, longitude)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Blood Bank Inventory
    await conn.query(`
      CREATE TABLE IF NOT EXISTS blood_bank_inventory (
        inventory_id INT AUTO_INCREMENT PRIMARY KEY,
        bank_id INT NOT NULL,
        blood_type VARCHAR(5),
        units_available INT DEFAULT 0,
        units_reserved INT DEFAULT 0,
        reorder_level INT DEFAULT 5,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY unique_bank_type (bank_id, blood_type),
        INDEX idx_blood_type (blood_type),
        FOREIGN KEY (bank_id) REFERENCES blood_banks(bank_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Hospitals
    await conn.query(`
      CREATE TABLE IF NOT EXISTS hospitals (
        hospital_id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120),
        address VARCHAR(200),
        city VARCHAR(120),
        phone VARCHAR(30),
        email VARCHAR(120),
        latitude DECIMAL(10,8),
        longitude DECIMAL(11,8),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_city (city),
        INDEX idx_coordinates (latitude, longitude)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // ========================
    // ADVANCED FEATURES
    // ========================

    // Health Profiles
    await conn.query(`
      CREATE TABLE IF NOT EXISTS health_profiles (
        profile_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL UNIQUE,
        allergies TEXT,
        med_history TEXT,
        chronic_diseases TEXT,
        current_medications TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Tax Receipts
    await conn.query(`
      CREATE TABLE IF NOT EXISTS tax_receipts (
        receipt_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        receipt_code VARCHAR(40),
        amount DECIMAL(10,2) DEFAULT 0,
        appointment_id INT NULL,
        receipt_type VARCHAR(50) DEFAULT 'Donation',
        donation_count INT DEFAULT 1,
        issued_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user (user_id),
        FOREIGN KEY (user_id) REFERENCES users(user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Rewards Claims
    await conn.query(`
      CREATE TABLE IF NOT EXISTS rewards_claims (
        claim_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        item_name VARCHAR(100),
        points_value INT DEFAULT 0,
        claimed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user (user_id),
        FOREIGN KEY (user_id) REFERENCES users(user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Camps
    await conn.query(`
      CREATE TABLE IF NOT EXISTS camps (
        camp_id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100),
        location VARCHAR(200),
        camp_date DATE,
        start_time TIME,
        end_time TIME,
        participants INT DEFAULT 0,
        units_collected INT DEFAULT 0,
        status VARCHAR(20) DEFAULT 'Scheduled',
        organizer_id INT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_date (camp_date),
        INDEX idx_status (status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // ========================
    // REPORTING & ANALYTICS
    // ========================

    // Activity Logs
    await conn.query(`
      CREATE TABLE IF NOT EXISTS activity_logs (
        log_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT,
        action VARCHAR(60),
        details JSON,
        ip_address VARCHAR(45),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user (user_id),
        INDEX idx_action (action),
        INDEX idx_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Reports Log
    await conn.query(`
      CREATE TABLE IF NOT EXISTS reports_log (
        log_id INT AUTO_INCREMENT PRIMARY KEY,
        report_type VARCHAR(50),
        data JSON,
        generated_by INT,
        generated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_type (report_type),
        INDEX idx_generated (generated_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // ========================
    // ADDITIONAL FEATURES
    // ========================

    // Contact Messages
    await conn.query(`
      CREATE TABLE IF NOT EXISTS contact_messages (
        contact_id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120),
        email VARCHAR(120),
        phone VARCHAR(30),
        subject VARCHAR(160),
        message TEXT,
        status VARCHAR(30) DEFAULT 'New',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_status (status),
        INDEX idx_email (email),
        INDEX idx_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Password Resets
    await conn.query(`
      CREATE TABLE IF NOT EXISTS password_resets (
        reset_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        reset_code VARCHAR(12),
        expires_at DATETIME,
        used_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user (user_id),
        INDEX idx_expires (expires_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Views and Procedures
    await createViews(conn);
    await createProcedures(conn);

    console.log('✅ Database schema initialization complete!');
    return { ok: true };
  } finally {
    conn.release();
  }
}

async function createViews(conn) {
  try {
    await conn.query('DROP VIEW IF EXISTS available_donors_view');
    await conn.query(`
      CREATE VIEW available_donors_view AS
      SELECT 
        d.donor_id, 
        d.donor_name, 
        d.ic AS blood_group, 
        d.do_add AS location_text, 
        d.available_status, 
        d.verified_status,
        d.last_donation_date,
        u.email,
        u.phone
      FROM donor d
      LEFT JOIN users u ON d.donor_id = u.donor_id
      WHERE COALESCE(d.available_status, 'Available') = 'Available'
    `);

    await conn.query('DROP VIEW IF EXISTS blood_inventory_summary');
    await conn.query(`
      CREATE VIEW blood_inventory_summary AS
      SELECT 
        blood_type,
        COUNT(*) as total_units,
        SUM(CASE WHEN status = 'Available' THEN units_available ELSE 0 END) as available_units,
        SUM(CASE WHEN status = 'Reserved' THEN units_available ELSE 0 END) as reserved_units,
        MIN(expiry_date) as earliest_expiry,
        MAX(donation_date) as latest_donation
      FROM blood
      GROUP BY blood_type
    `);

    console.log('✅ Views created');
  } catch (e) {
    console.log('⚠️  Views creation warning:', e.message);
  }
}

async function createProcedures(conn) {
  try {
    await conn.query('DROP PROCEDURE IF EXISTS sp_match_donors');
    await conn.query(`
      CREATE PROCEDURE sp_match_donors(IN p_blood_type VARCHAR(5), IN p_location VARCHAR(200))
      BEGIN
        SELECT 
          d.donor_id, 
          d.donor_name, 
          d.ic AS blood_group, 
          d.do_add AS location_text, 
          d.available_status,
          d.verified_status,
          DATEDIFF(NOW(), d.last_donation_date) as days_since_donation
        FROM donor d
        WHERE d.ic = p_blood_type
          AND COALESCE(d.available_status, 'Available') = 'Available'
          AND (p_location IS NULL OR p_location = '' OR d.do_add LIKE CONCAT('%', p_location, '%'))
        ORDER BY d.verified_status DESC, d.donor_id DESC
        LIMIT 50;
      END
    `);

    console.log('✅ Procedures created');
  } catch (e) {
    console.log('⚠️  Procedures creation warning:', e.message);
  }
}

module.exports = { pool, ensureCompleteSchema };
