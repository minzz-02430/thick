const {pool}=require('../src/config/db');
async function setup() {
  const [[row]]=await pool.query('SELECT DATABASE() AS db');
  if(row.db!=='hoa_ma_toan_crm')throw new Error('Unexpected database, migration stopped');
  await require("./upgradeQA")(pool);
  await pool.query("CREATE TABLE IF NOT EXISTS crm_workspace (id TINYINT PRIMARY KEY, revision INT UNSIGNED NOT NULL DEFAULT 0, extra JSON NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)");
  await pool.execute("INSERT IGNORE INTO crm_workspace(id,revision,extra) VALUES(1,0,'{}')");
}
module.exports=setup;
if(require.main===module)setup().then(()=>console.log('CRM workspace ready')).catch(e=>{console.error(e.code||e.name);process.exitCode=1}).finally(()=>pool.end());
