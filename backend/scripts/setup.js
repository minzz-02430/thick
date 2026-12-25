const {pool}=require('../src/config/db');
async function setup() {
  const [[row]]=await pool.query('SELECT DATABASE() AS db');
  if(row.db!=='hoa_ma_toan_crm')throw new Error('Unexpected database, migration stopped');
  await require("./upgradeQA")(pool);
  await pool.query("CREATE TABLE IF NOT EXISTS crm_workspace (id TINYINT PRIMARY KEY, revision INT UNSIGNED NOT NULL DEFAULT 0, extra JSON NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)");
  await pool.execute("INSERT IGNORE INTO crm_workspace(id,revision,extra) VALUES(1,0,'{}')");
  const [[workspace]]=await pool.query('SELECT extra FROM crm_workspace WHERE id=1');
  const extra=typeof workspace.extra==='string'?JSON.parse(workspace.extra):workspace.extra;
  for(const klass of extra.classes||[]){
    if(klass.branch && klass.dbId)await pool.execute('UPDATE classes SET branch=? WHERE id=? AND branch IS NULL',[klass.branch,klass.dbId]);
  }
  await pool.query('UPDATE classes c JOIN users u ON c.teacher_id=u.id SET c.branch=u.branch WHERE c.branch IS NULL AND u.branch IS NOT NULL');
}
module.exports=setup;
if(require.main===module)setup().then(()=>console.log('CRM workspace ready')).catch(e=>{console.error(e.code||e.name);process.exitCode=1}).finally(()=>pool.end());
