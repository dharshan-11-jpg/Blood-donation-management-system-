# 🩸 BloodFlow - **Role-Based Access**

## **USER DASHBOARD** (User login → User Dashboard)
```
✅ Find Donors (search/match)
✅ Create Requests (patient blood needs)
✅ Book Appointments 
✅ Emergency Request
✅ QR Generator (personal)
✅ Profile/History
```
**User:** Request → emergency → track

## **ADMIN DASHBOARD** (Admin login → Admin Dashboard) 
```
✅ Patients (CRUD + link requests)
✅ Blood Bank (stock/expiry/alerts)
✅ Approve Requests → DELIVERY (/delivery.html)
✅ Appointments control
✅ Full reports/analytics
✅ QR Admin tools
```
**Admin:** Approve → allocate → delivery

## **Delivery Flow:**
```
User: Request blood → Admin: Approve (/requests.html) 
→ Allocate (/blood.html) → Delivery (/delivery.html) → QR Cert
```

**Live URLs:**
- User: localhost:3000 → Register User → User Dashboard
- Admin: Register Admin → Admin Dashboard → **Approval/Delivery**

**Test:** 
1. User request → Admin approve → delivery complete!

**Both dashboards have buttons** – role-based! 🩸👑


