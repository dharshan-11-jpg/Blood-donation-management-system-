(async () => {
  const base = 'http://localhost:3000';
  const jar = new Map();
  function cookieHeader() {
    return Array.from(jar.entries()).map(([k,v]) => `${k}=${v}`).join('; ');
  }
  function storeSetCookie(setCookie) {
    if(!setCookie) return;
    if (Array.isArray(setCookie)) setCookie.forEach(storeSetCookie);
    else {
      const part = setCookie.split(';')[0];
      const [k,v] = part.split('=');
      jar.set(k, v);
    }
  }

  async function req(path, opts = {}){
    const headers = opts.headers || {};
    const ch = cookieHeader(); if (ch) headers['Cookie'] = ch;
    if (opts.json) { headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(opts.json); }
    const res = await fetch(base + path, { method: opts.method || 'GET', headers, body: opts.body, redirect: 'manual' });
    const sc = res.headers.get('set-cookie'); if (sc) storeSetCookie(sc);
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch(e) { body = text; }
    return { status: res.status, headers: res.headers, body };
  }

  console.log('1) Register user');
  let r = await req('/auth/register', { method: 'POST', json: { username: 'smoke_user', password: 'pass', email: 'smoke_user@example.test', name: 'Smoke User' } });
  console.log('->', r.status, r.body);
  if (r.status !== 201) {
    // try login if already exists
    console.log('User exists or register failed, attempting login');
    r = await req('/auth/login', { method: 'POST', json: { username: 'smoke_user', password: 'pass' } });
    console.log('login->', r.status, r.body);
  }

  console.log('\n2) Create donor for user (uses session)');
  r = await req('/donors/register', { method: 'POST', json: { donor_name: 'Smoke User', do_phno: '999', gender: 'Other', ic: 'O+', weight: 70 } });
  console.log('->', r.status, r.body);
  const donorId = r.body && r.body.donor_id;

  console.log('\n3) Book appointment (user)');
  const apptTime = new Date(Date.now() + 24*3600*1000).toISOString().slice(0,19).replace('T',' ');
  r = await req('/appointments', { method: 'POST', json: { appt_date_time: apptTime } });
  console.log('->', r.status, r.body);

  console.log('\n4) List appointments (user)');
  r = await req('/appointments');
  console.log('->', r.status, r.body);
  const apptId = Array.isArray(r.body) && r.body[0] && r.body[0].appt_id;

  console.log('\n5) Register admin');
  // Use a fresh jar for admin so we simulate separate session
  const jarAdmin = new Map();
  function adminReq(path, opts = {}){
    const headers = opts.headers || {};
    const ch = Array.from(jarAdmin.entries()).map(([k,v]) => `${k}=${v}`).join('; ');
    if (ch) headers['Cookie'] = ch;
    if (opts.json) { headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(opts.json); }
    return fetch(base+path, { method: opts.method || 'GET', headers, body: opts.body, redirect:'manual' }).then(async res=>{
      const sc = res.headers.get('set-cookie'); if (sc) {
        const part = sc.split(';')[0]; const [k,v] = part.split('='); jarAdmin.set(k,v);
      }
      const text = await res.text();
      try { return { status: res.status, body: JSON.parse(text) }; } catch(e){ return { status: res.status, body: text }; }
    });
  }
  r = await adminReq('/auth/register', { method: 'POST', json: { username: 'smoke_admin', password: 'adminpass', email: 'smoke_admin@example.test', name: 'Smoke Admin', role: 'admin' } });
  console.log('->', r.status, r.body);
  if (r.status !== 201) {
    console.log('Admin exists or register failed, attempting login');
    r = await adminReq('/auth/login', { method: 'POST', json: { username: 'smoke_admin', password: 'adminpass' } });
    console.log('admin login->', r.status, r.body);
  }

  console.log('\n6) Admin approve appointment');
  if (!apptId) { console.error('No appointment id found, aborting'); process.exit(1); }
  r = await adminReq(`/appointments/${apptId}/approve`, { method: 'POST' });
  console.log('->', r.status, r.body);

  console.log('\n7) Admin fetch receipt');
  r = await adminReq(`/appointments/${apptId}/receipt`);
  console.log('->', r.status, r.body);

  console.log('\n8) Admin fetch health-report');
  r = await adminReq(`/appointments/${apptId}/health-report`);
  console.log('->', r.status, r.body);

  console.log('\nSMOKE TEST COMPLETE');
})();
