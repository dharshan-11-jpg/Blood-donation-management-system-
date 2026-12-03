const db = require('../db');
(async ()=>{
  const conn = await db.pool.getConnection();
  try{
    console.log('Altering donor_id to AUTO_INCREMENT...');
    await conn.query("ALTER TABLE donor MODIFY donor_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY");
    console.log('Altered successfully');
  } catch(e){
    console.error('Error altering:', e.message);
  } finally{ conn.release(); process.exit(0); }
})();
