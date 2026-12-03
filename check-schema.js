const mysql = require('mysql2/promise');
(async ()=>{
  try{
    const c = await mysql.createConnection({host:process.env.DB_HOST||'localhost', user:process.env.DB_USER||'root', password:process.env.DB_PASS||'', database:process.env.DB_NAME||'blooddonationdb'});
    const [rows] = await c.query("SELECT COLUMN_TYPE, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='donor' AND column_name='ic'");
    console.log(rows);
    await c.end();
  } catch(e){ console.error('ERR', e.message); process.exit(1); }
})();
