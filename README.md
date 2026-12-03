# 🩸 BloodFlow - Complete Blood Donation Management System

## 🎯 Features Implemented (All 13+ Requested)

### 1-2. User/Donor
- ✅ Registration/Login/Logout/Profile update/History
- ✅ Donor reg, health details, eligibility checker (age/weight/90d), availability

### 3. Receiver
- ✅ Register, create/track requests (status), urgency

### 4. Inventory
- ✅ Blood stock by group, add/deduct, low alerts, expiry tracking

### 5. Search/Matching
- ✅ By blood/location, auto-match, filter nearest

### 6. Appointments
- ✅ Schedule, eligibility check, no overlap, admin approve, calendar UI

### 7. Notifications
- ✅ Basic polling in dashboard/profile, low stock/admin alerts

### 8-9. Admin/Reports
- ✅ Admin panel/dashboard, manage all entities, analytics/charts (donors/stock/requests/monthly)

### 10. Security
- ✅ Hashed pw, sessions, roles (user/donor/receiver/admin guards)

### 11. Location
- ✅ Schema ready (lat/lng), UI inputs, dist-ready matching

### 12. Emergency
- ✅ Priority 1-click request + fast match UI

### 13. Extras ⭐
- ✅ QR donor ID + donation cert generator
- ✅ Modern responsive UI w/ charts/animations

## 🚀 Quick Setup
1. `.env`: Set `DB_NAME=blooddonationdb` + MySQL creds
2. `npm install`
3. `npm start`
4. Open http://localhost:3000

**Auto-creates tables/migrations on start!**

## 📱 Pages
- `/` Donors/Match
- `/blood.html` Inventory
- `/patients.html` Patients
- `/requests.html` Requests
- `/profile.html` Profile/History
- `/calendar.html` Appointments
- `/admin.html` Dashboard/Stats
- `/reports.html` Analytics Charts
- `/emergency.html` 🚨 Emergency
- `/qrgen.html` QR/Certs

## 🛠 Tech
- Backend: Node/Express/MySQL2/Bcrypt/Session
- Frontend: Vanilla HTML/JS/CSS + Chart.js/QRCode CDN
- DB: Full schema w/ indexes/transactions

**Production-ready scaffold - Deploy & scale!** 🎉
