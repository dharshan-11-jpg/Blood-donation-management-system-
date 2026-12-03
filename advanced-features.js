const bcrypt = require('bcrypt');

const BLOOD_COMPATIBILITY = {
  'O-': ['O-'],
  'O+': ['O-', 'O+'],
  'A-': ['O-', 'A-'],
  'A+': ['O-', 'O+', 'A-', 'A+'],
  'B-': ['O-', 'B-'],
  'B+': ['O-', 'O+', 'B-', 'B+'],
  'AB-': ['O-', 'A-', 'B-', 'AB-'],
  'AB+': ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+']
};

function normalizeLocation(value) {
  return String(value || '').trim().toLowerCase();
}

function estimateDistance(source, target) {
  const from = normalizeLocation(source);
  const to = normalizeLocation(target);
  if (!from || !to) return 12;
  if (from === to) return 2;
  if (from.includes(to) || to.includes(from)) return 4;
  return 18;
}

function scoreMatch({ donor, request }) {
  const compatible = (BLOOD_COMPATIBILITY[request.blood_type] || [request.blood_type]).includes(donor.ic);
  if (!compatible) return null;

  let score = 100;
  if (donor.available_status && donor.available_status !== 'Available') score -= 35;
  if (request.urgency_level === 'Critical') score += 5;
  if (request.emergency_flag) score += 10;
  if (donor.verified_status === 'Verified') score += 5;
  if (donor.last_donation_date) {
    const gapDays = Math.floor((Date.now() - new Date(donor.last_donation_date).getTime()) / (1000 * 60 * 60 * 24));
    if (gapDays < 90) score -= 60;
  }
  const distanceKm = estimateDistance(request.hospital_address || request.location_text, donor.do_add);
  score -= Math.min(30, Math.round(distanceKm));
  return { compatibilityScore: Math.max(10, score), distanceKm };
}

module.exports = function advancedFeatures(app, db) {
  const requireLogin = (req, res, next) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Login required' });
    next();
  };

  const requireAdmin = (req, res, next) => {
    if (!req.session.userId || req.session.role !== 'admin') {
      return res.status(403).json({ error: 'Admin only' });
    }
    next();
  };

  async function createRequestMatches(requestId) {
    const [[request]] = await db.pool.query('SELECT * FROM blood_requests WHERE request_id = ? LIMIT 1', [requestId]);
    if (!request) return [];

    await db.pool.query('DELETE FROM request_matches WHERE request_id = ?', [requestId]);

    const compatibleGroups = BLOOD_COMPATIBILITY[request.blood_type] || [request.blood_type];
    const [donors] = await db.pool.query(
      `SELECT donor_id, donor_name, ic, do_add, available_status, verified_status, last_donation_date
       FROM donor
       WHERE ic IN (?)`,
      [compatibleGroups]
    );

    const matches = [];
    for (const donor of donors) {
      const result = scoreMatch({ donor, request });
      if (!result) continue;
      await db.pool.query(
        `INSERT INTO request_matches
        (request_id, donor_id, compatibility_score, distance_km, status)
        VALUES (?, ?, ?, ?, ?)`,
        [requestId, donor.donor_id, result.compatibilityScore, result.distanceKm, 'Suggested']
      );
      matches.push({
        donor_id: donor.donor_id,
        donor_name: donor.donor_name,
        blood_group: donor.ic,
        compatibility_score: result.compatibilityScore,
        distance_km: result.distanceKm
      });
    }

    return matches.sort((a, b) => b.compatibility_score - a.compatibility_score || a.distance_km - b.distance_km);
  }

  app.get('/public/overview', async (req, res) => {
    try {
      const [[counts]] = await db.pool.query(`
        SELECT
          (SELECT COUNT(*) FROM users) AS totalUsers,
          (SELECT COUNT(*) FROM donor) AS totalDonors,
          (SELECT COUNT(*) FROM blood) AS totalDonations,
          (SELECT COUNT(*) FROM blood_requests WHERE emergency_flag = TRUE AND status = 'Pending') AS activeEmergencyRequests,
          (SELECT COUNT(*) FROM blood_requests WHERE status = 'Pending') AS activeRequests,
          (SELECT COUNT(*) FROM blood_banks) AS bloodBanks,
          (SELECT COUNT(*) FROM camps) AS camps
      `);
      const [inventory] = await db.pool.query(`
        SELECT blood_type, SUM(units_available) AS units
        FROM blood
        GROUP BY blood_type
        ORDER BY blood_type ASC
      `);
      res.json({ counts, inventory });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/public/donors/search', async (req, res) => {
    try {
      const { blood_group, location } = req.query;
      let sql = `
        SELECT donor_id, donor_name, ic AS blood_group, do_add AS location_text, available_status, verified_status, last_donation_date
        FROM donor
        WHERE COALESCE(available_status, 'Available') = 'Available'
      `;
      const params = [];
      if (blood_group) {
        sql += ' AND ic = ?';
        params.push(blood_group);
      }
      if (location) {
        sql += ' AND do_add LIKE ?';
        params.push(`%${location}%`);
      }
      sql += ' ORDER BY verified_status = "Verified" DESC, donor_id DESC LIMIT 50';
      const [rows] = await db.pool.query(sql, params);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/public/blood-banks', async (req, res) => {
    try {
      const [rows] = await db.pool.query(`
        SELECT b.*, i.blood_type, i.units_available
        FROM blood_banks b
        LEFT JOIN blood_bank_inventory i ON i.bank_id = b.bank_id
        ORDER BY b.bank_id ASC, i.blood_type ASC
      `);
      const banks = [];
      for (const row of rows) {
        let bank = banks.find((item) => item.bank_id === row.bank_id);
        if (!bank) {
          bank = {
            bank_id: row.bank_id,
            name: row.name,
            address: row.address,
            city: row.city,
            phone: row.phone,
            email: row.email,
            emergency_helpline: row.emergency_helpline,
            inventory: []
          };
          banks.push(bank);
        }
        if (row.blood_type) {
          bank.inventory.push({ blood_type: row.blood_type, units_available: row.units_available });
        }
      }
      res.json(banks);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/public/camps', async (req, res) => {
    try {
      await db.pool.query(`
        CREATE TABLE IF NOT EXISTS camps (
          camp_id INT AUTO_INCREMENT PRIMARY KEY,
          name VARCHAR(100),
          location VARCHAR(200),
          camp_date DATE,
          participants INT DEFAULT 0,
          units_collected INT DEFAULT 0,
          status VARCHAR(20) DEFAULT 'Scheduled'
        )
      `);
      const [rows] = await db.pool.query('SELECT * FROM camps ORDER BY camp_date ASC');
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/public/contact', async (req, res) => {
    try {
      const { name, email, phone, subject, message } = req.body;
      if (!name || !email || !message) {
        return res.status(400).json({ error: 'name, email and message are required' });
      }
      await db.pool.query(
        'INSERT INTO contact_messages (name, email, phone, subject, message) VALUES (?, ?, ?, ?, ?)',
        [name, email, phone || null, subject || null, message]
      );
      res.status(201).json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/auth/request-verification', requireLogin, async (req, res) => {
    try {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      const expiry = new Date(Date.now() + (1000 * 60 * 15));
      await db.pool.query(
        'UPDATE users SET verification_code = ?, verification_expiry = ? WHERE user_id = ?',
        [code, expiry, req.session.userId]
      );
      res.json({ ok: true, verificationCode: code, expiresAt: expiry });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/auth/verify-email', requireLogin, async (req, res) => {
    try {
      const { code } = req.body;
      const [[user]] = await db.pool.query(
        'SELECT verification_code, verification_expiry FROM users WHERE user_id = ? LIMIT 1',
        [req.session.userId]
      );
      if (!user || !code || user.verification_code !== code) {
        return res.status(400).json({ error: 'Invalid verification code' });
      }
      if (!user.verification_expiry || new Date(user.verification_expiry).getTime() < Date.now()) {
        return res.status(400).json({ error: 'Verification code expired' });
      }
      await db.pool.query(
        'UPDATE users SET email_verified = TRUE, verification_code = NULL, verification_expiry = NULL WHERE user_id = ?',
        [req.session.userId]
      );
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/auth/forgot-password', async (req, res) => {
    try {
      const { email } = req.body;
      if (!email) return res.status(400).json({ error: 'Email required' });
      const [rows] = await db.pool.query('SELECT user_id FROM users WHERE email = ? LIMIT 1', [email]);
      if (!rows.length) return res.json({ ok: true });
      const resetCode = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = new Date(Date.now() + (1000 * 60 * 15));
      await db.pool.query(
        'INSERT INTO password_resets (user_id, reset_code, expires_at) VALUES (?, ?, ?)',
        [rows[0].user_id, resetCode, expiresAt]
      );
      res.json({ ok: true, resetCode, expiresAt });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/auth/reset-password', async (req, res) => {
    try {
      const { email, reset_code, password } = req.body;
      if (!email || !reset_code || !password) {
        return res.status(400).json({ error: 'email, reset_code and password are required' });
      }
      const [users] = await db.pool.query('SELECT user_id FROM users WHERE email = ? LIMIT 1', [email]);
      if (!users.length) return res.status(400).json({ error: 'User not found' });
      const userId = users[0].user_id;
      const [codes] = await db.pool.query(
        `SELECT * FROM password_resets
         WHERE user_id = ? AND reset_code = ? AND used_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
        [userId, reset_code]
      );
      const reset = codes[0];
      if (!reset) return res.status(400).json({ error: 'Invalid reset code' });
      if (new Date(reset.expires_at).getTime() < Date.now()) {
        return res.status(400).json({ error: 'Reset code expired' });
      }
      const hash = await bcrypt.hash(password, 10);
      await db.pool.query('UPDATE users SET password_hash = ? WHERE user_id = ?', [hash, userId]);
      await db.pool.query('UPDATE password_resets SET used_at = NOW() WHERE reset_id = ?', [reset.reset_id]);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/profile/details', requireLogin, async (req, res) => {
    try {
      const [[user]] = await db.pool.query(
        `SELECT user_id, username, name, email, role, phone, age, gender, blood_group, photo_url,
                account_type, email_verified, dark_mode, preferred_language, privacy_level, status
         FROM users WHERE user_id = ? LIMIT 1`,
        [req.session.userId]
      );
      const [locations] = await db.pool.query(
        'SELECT latitude, longitude, address, updated_at FROM locations WHERE user_id = ? LIMIT 1',
        [req.session.userId]
      );
      res.json({ user, location: locations[0] || null });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/profile/details', requireLogin, async (req, res) => {
    try {
      const allowed = ['name', 'email', 'phone', 'age', 'gender', 'blood_group', 'photo_url', 'account_type', 'dark_mode', 'preferred_language', 'privacy_level'];
      const updates = [];
      const params = [];
      for (const field of allowed) {
        if (Object.prototype.hasOwnProperty.call(req.body, field)) {
          updates.push(`${field} = ?`);
          params.push(req.body[field]);
        }
      }
      if (updates.length) {
        params.push(req.session.userId);
        await db.pool.query(`UPDATE users SET ${updates.join(', ')} WHERE user_id = ?`, params);
      }
      if (Object.prototype.hasOwnProperty.call(req.body, 'address') ||
          Object.prototype.hasOwnProperty.call(req.body, 'latitude') ||
          Object.prototype.hasOwnProperty.call(req.body, 'longitude')) {
        const address = req.body.address || null;
        const latitude = req.body.latitude || null;
        const longitude = req.body.longitude || null;
        await db.pool.query(
          `INSERT INTO locations (user_id, latitude, longitude, address)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE latitude = VALUES(latitude), longitude = VALUES(longitude), address = VALUES(address)`,
          [req.session.userId, latitude, longitude, address]
        );
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/donor/settings', requireLogin, async (req, res) => {
    try {
      const [[user]] = await db.pool.query('SELECT donor_id FROM users WHERE user_id = ? LIMIT 1', [req.session.userId]);
      if (!user || !user.donor_id) return res.status(400).json({ error: 'No donor profile linked' });
      const allowed = ['available_status', 'last_donation_date', 'do_add', 'latitude', 'longitude'];
      const updates = [];
      const params = [];
      for (const field of allowed) {
        if (Object.prototype.hasOwnProperty.call(req.body, field)) {
          updates.push(`${field} = ?`);
          params.push(req.body[field]);
        }
      }
      if (!updates.length) return res.status(400).json({ error: 'No donor fields supplied' });
      params.push(user.donor_id);
      await db.pool.query(`UPDATE donor SET ${updates.join(', ')} WHERE donor_id = ?`, params);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/requests/:id', requireLogin, async (req, res) => {
    try {
      const [[request]] = await db.pool.query('SELECT * FROM blood_requests WHERE request_id = ? LIMIT 1', [req.params.id]);
      if (!request) return res.status(404).json({ error: 'Request not found' });
      if (req.session.role !== 'admin' && request.patient_id !== req.session.userId) {
        return res.status(403).json({ error: 'Not allowed' });
      }
      const allowed = ['blood_type', 'units_required', 'urgency_level', 'hospital_name', 'hospital_address', 'contact_phone', 'notes', 'emergency_flag', 'status'];
      const updates = [];
      const params = [];
      for (const field of allowed) {
        if (Object.prototype.hasOwnProperty.call(req.body, field)) {
          updates.push(`${field} = ?`);
          params.push(req.body[field]);
        }
      }
      if (!updates.length) return res.status(400).json({ error: 'No fields to update' });
      params.push(req.params.id);
      await db.pool.query(`UPDATE blood_requests SET ${updates.join(', ')} WHERE request_id = ?`, params);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/requests/:id', requireLogin, async (req, res) => {
    try {
      const [[request]] = await db.pool.query('SELECT * FROM blood_requests WHERE request_id = ? LIMIT 1', [req.params.id]);
      if (!request) return res.status(404).json({ error: 'Request not found' });
      if (req.session.role !== 'admin' && request.patient_id !== req.session.userId) {
        return res.status(403).json({ error: 'Not allowed' });
      }
      await db.pool.query('UPDATE blood_requests SET status = ? WHERE request_id = ?', ['Cancelled', req.params.id]);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/requests/:id/broadcast', requireLogin, async (req, res) => {
    try {
      const [[request]] = await db.pool.query('SELECT * FROM blood_requests WHERE request_id = ? LIMIT 1', [req.params.id]);
      if (!request) return res.status(404).json({ error: 'Request not found' });
      if (req.session.role !== 'admin' && request.patient_id !== req.session.userId) {
        return res.status(403).json({ error: 'Not allowed' });
      }
      const matches = await createRequestMatches(req.params.id);
      for (const match of matches.slice(0, 10)) {
        const [users] = await db.pool.query('SELECT user_id FROM users WHERE donor_id = ? LIMIT 1', [match.donor_id]);
        if (users[0]) {
          await db.pool.query(
            'INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)',
            [users[0].user_id, 'request', 'New blood request match', `A ${request.blood_type} request needs ${request.units_required} unit(s).`]
          );
        }
      }
      res.json({ ok: true, matches });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/requests/:id/matches', requireLogin, async (req, res) => {
    try {
      const [[request]] = await db.pool.query('SELECT * FROM blood_requests WHERE request_id = ? LIMIT 1', [req.params.id]);
      if (!request) return res.status(404).json({ error: 'Request not found' });
      if (req.session.role !== 'admin' && request.patient_id !== req.session.userId) {
        return res.status(403).json({ error: 'Not allowed' });
      }
      let [rows] = await db.pool.query(
        `SELECT m.*, d.donor_name, d.ic AS blood_group, d.do_add AS location_text, d.available_status
         FROM request_matches m
         JOIN donor d ON d.donor_id = m.donor_id
         WHERE m.request_id = ?
         ORDER BY m.compatibility_score DESC, m.distance_km ASC`,
        [req.params.id]
      );
      if (!rows.length) {
        await createRequestMatches(req.params.id);
        [rows] = await db.pool.query(
          `SELECT m.*, d.donor_name, d.ic AS blood_group, d.do_add AS location_text, d.available_status
           FROM request_matches m
           JOIN donor d ON d.donor_id = m.donor_id
           WHERE m.request_id = ?
           ORDER BY m.compatibility_score DESC, m.distance_km ASC`,
          [req.params.id]
        );
      }
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/matches/:id/respond', requireLogin, async (req, res) => {
    try {
      const { status } = req.body;
      const [[user]] = await db.pool.query('SELECT donor_id FROM users WHERE user_id = ? LIMIT 1', [req.session.userId]);
      if (!user || !user.donor_id) return res.status(403).json({ error: 'Donor profile required' });
      const [[match]] = await db.pool.query('SELECT * FROM request_matches WHERE match_id = ? LIMIT 1', [req.params.id]);
      if (!match || match.donor_id !== user.donor_id) return res.status(404).json({ error: 'Match not found' });
      await db.pool.query('UPDATE request_matches SET status = ? WHERE match_id = ?', [status || 'Accepted', req.params.id]);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/donor/incoming-requests', requireLogin, async (req, res) => {
    try {
      const [[user]] = await db.pool.query('SELECT donor_id FROM users WHERE user_id = ? LIMIT 1', [req.session.userId]);
      if (!user || !user.donor_id) return res.json([]);
      const [rows] = await db.pool.query(
        `SELECT m.*, r.blood_type, r.units_required, r.urgency_level, r.hospital_name, r.hospital_address, r.emergency_flag
         FROM request_matches m
         JOIN blood_requests r ON r.request_id = m.request_id
         WHERE m.donor_id = ?
         ORDER BY m.created_at DESC`,
        [user.donor_id]
      );
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/notifications', requireLogin, async (req, res) => {
    try {
      const [rows] = await db.pool.query(
        'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
        [req.session.userId]
      );
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/notifications/:id/read', requireLogin, async (req, res) => {
    try {
      await db.pool.query('UPDATE notifications SET is_read = TRUE WHERE notif_id = ? AND user_id = ?', [req.params.id, req.session.userId]);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/chat/request/:requestId', requireLogin, async (req, res) => {
    try {
      const [rows] = await db.pool.query(
        `SELECT message_id, user_id, sender, target_user_id, request_id, content, created_at, is_read
         FROM messages
         WHERE request_id = ?
         ORDER BY created_at ASC`,
        [req.params.requestId]
      );
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/chat/request/:requestId', requireLogin, async (req, res) => {
    try {
      const { content, target_user_id } = req.body;
      if (!content) return res.status(400).json({ error: 'Message content required' });
      await db.pool.query(
        `INSERT INTO messages (user_id, sender, target_user_id, request_id, content, is_read)
         VALUES (?, ?, ?, ?, ?, FALSE)`,
        [req.session.userId, req.session.role === 'admin' ? 'Admin' : 'User', target_user_id || null, req.params.requestId, content]
      );
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/blood-banks', async (req, res) => {
    try {
      const [rows] = await db.pool.query('SELECT * FROM blood_banks ORDER BY name ASC');
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/blood-banks', requireAdmin, async (req, res) => {
    try {
      const { name, address, city, phone, email, latitude, longitude, emergency_helpline } = req.body;
      if (!name) return res.status(400).json({ error: 'Bank name required' });
      const [result] = await db.pool.query(
        `INSERT INTO blood_banks (name, address, city, phone, email, latitude, longitude, emergency_helpline)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [name, address || null, city || null, phone || null, email || null, latitude || null, longitude || null, emergency_helpline || null]
      );
      res.status(201).json({ bank_id: result.insertId });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/blood-banks/:id', requireAdmin, async (req, res) => {
    try {
      const allowed = ['name', 'address', 'city', 'phone', 'email', 'latitude', 'longitude', 'emergency_helpline'];
      const updates = [];
      const params = [];
      for (const field of allowed) {
        if (Object.prototype.hasOwnProperty.call(req.body, field)) {
          updates.push(`${field} = ?`);
          params.push(req.body[field]);
        }
      }
      if (!updates.length) return res.status(400).json({ error: 'No bank fields supplied' });
      params.push(req.params.id);
      await db.pool.query(`UPDATE blood_banks SET ${updates.join(', ')} WHERE bank_id = ?`, params);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/admin/overview', requireAdmin, async (req, res) => {
    try {
      const [[stats]] = await db.pool.query(`
        SELECT
          (SELECT COUNT(*) FROM users) AS totalUsers,
          (SELECT COUNT(*) FROM users WHERE role = 'user') AS totalStandardUsers,
          (SELECT COUNT(*) FROM donor) AS activeDonors,
          (SELECT COUNT(*) FROM blood_requests) AS totalRequests,
          (SELECT COUNT(*) FROM blood_requests WHERE emergency_flag = TRUE AND status = 'Pending') AS emergencyCases,
          (SELECT COUNT(*) FROM users WHERE status = 'Blocked') AS blockedUsers,
          (SELECT COUNT(*) FROM contact_messages WHERE status = 'New') AS unreadContacts
      `);
      const [monthlyDonations] = await db.pool.query(`
        SELECT DATE_FORMAT(COALESCE(donation_date, created_at), '%Y-%m') AS month, COUNT(*) AS total
        FROM blood
        GROUP BY month
        ORDER BY month DESC
        LIMIT 12
      `);
      const [userGrowth] = await db.pool.query(`
        SELECT DATE_FORMAT(COALESCE(last_seen, NOW()), '%Y-%m') AS month, COUNT(*) AS total
        FROM users
        GROUP BY month
        ORDER BY month DESC
        LIMIT 12
      `);
      res.json({ stats, monthlyDonations, userGrowth });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/admin/users', requireAdmin, async (req, res) => {
    try {
      const [rows] = await db.pool.query(`
        SELECT user_id, username, email, name, role, account_type, status, email_verified, is_online, last_seen, donor_id, patient_id
        FROM users
        ORDER BY user_id DESC
      `);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/admin/users/:id/verify-donor', requireAdmin, async (req, res) => {
    try {
      const [rows] = await db.pool.query('SELECT donor_id FROM users WHERE user_id = ? LIMIT 1', [req.params.id]);
      if (!rows.length || !rows[0].donor_id) return res.status(404).json({ error: 'Linked donor not found' });
      await db.pool.query('UPDATE donor SET verified_status = ? WHERE donor_id = ?', ['Verified', rows[0].donor_id]);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/leaderboard', async (req, res) => {
    try {
      const [rows] = await db.pool.query(`
        SELECT u.user_id, COALESCE(u.name, u.username) AS display_name, COUNT(b.blood_id) AS donation_count
        FROM users u
        LEFT JOIN blood b ON b.donor_id = u.donor_id
        GROUP BY u.user_id, display_name
        ORDER BY donation_count DESC, display_name ASC
        LIMIT 20
      `);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/map/points', async (req, res) => {
    try {
      const [banks] = await db.pool.query('SELECT bank_id AS id, name, latitude, longitude, address, "bank" AS type FROM blood_banks');
      const [camps] = await db.pool.query('SELECT camp_id AS id, name, NULL AS latitude, NULL AS longitude, location AS address, "camp" AS type FROM camps');
      const [donors] = await db.pool.query(
        'SELECT donor_id AS id, donor_name AS name, latitude, longitude, do_add AS address, "donor" AS type FROM donor WHERE latitude IS NOT NULL AND longitude IS NOT NULL'
      );
      res.json({ banks, camps, donors });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- REQUEST CENTER MATCHING & BROADCAST ---
  
  app.get('/requests/:id/matches', async (req, res) => {
    try {
      const requestId = Number(req.params.id);
      const [rows] = await db.pool.query(`
        SELECT m.*, d.donor_name, d.ic AS blood_group, d.do_add AS location_text, d.available_status
        FROM request_matches m
        JOIN donor d ON m.donor_id = d.donor_id
        WHERE m.request_id = ?
        ORDER BY m.compatibility_score DESC
      `, [requestId]);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/requests/:id/broadcast', async (req, res) => {
    try {
      const requestId = Number(req.params.id);
      const matches = await createRequestMatches(requestId);
      res.json({ ok: true, matches });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/donor/incoming-requests', async (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Login required' });
    try {
      const [[user]] = await db.pool.query('SELECT donor_id FROM users WHERE user_id = ?', [req.session.userId]);
      if (!user || !user.donor_id) return res.json([]);

      const [rows] = await db.pool.query(`
        SELECT m.match_id, m.compatibility_score, m.distance_km, m.status,
               r.request_id, r.blood_type, r.units_required, r.urgency_level, r.hospital_name, r.hospital_address
        FROM request_matches m
        JOIN blood_requests r ON m.request_id = r.request_id
        WHERE m.donor_id = ?
        ORDER BY r.request_id DESC
      `, [user.donor_id]);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/matches/:id/respond', async (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Login required' });
    try {
      const matchId = Number(req.params.id);
      const { status } = req.body;
      await db.pool.query('UPDATE request_matches SET status = ? WHERE match_id = ?', [status, matchId]);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
};
