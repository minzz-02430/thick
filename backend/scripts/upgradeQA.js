// Additive migration. Keep legacy grades without a known lesson separate.
async function upgradeQA(conn) {
  const [columns] = await conn.query(`SELECT TABLE_NAME AS tbl, COLUMN_NAME AS col, COLUMN_TYPE AS kind
    FROM information_schema.columns WHERE table_schema=DATABASE()
    AND table_name IN ('users','attendance_reports','grades','invoices','classes')`);
  const type = (table, field) => columns.find(c=>c.tbl===table && c.col===field)?.kind;
  if (!type('classes','branch'))
    await conn.query('ALTER TABLE classes ADD COLUMN branch VARCHAR(80) NULL');
  if (!type('invoices','paid_at'))
    await conn.query('ALTER TABLE invoices ADD COLUMN paid_at DATETIME NULL');
  if (!type('users','last_login_at'))
    await conn.query('ALTER TABLE users ADD COLUMN last_login_at DATETIME NULL');
  if (type('attendance_reports','attendance_status') === "enum('present','absent')")
    await conn.query("ALTER TABLE attendance_reports MODIFY attendance_status ENUM('present','absent','late') NOT NULL");
  if (!type('attendance_reports','crm_lesson'))
    await conn.query('ALTER TABLE attendance_reports ADD COLUMN crm_lesson VARCHAR(80) NULL');
  if (!type('grades','attendance_id'))
    await conn.query('ALTER TABLE grades ADD COLUMN attendance_id INT UNSIGNED NULL');
  for (const [table,index,keys] of [
    ['grades','uq_grade_attendance','attendance_id'],
    ['attendance_reports','uq_crm_lesson','enrollment_id,crm_lesson']
  ]) {
    const [rows]=await conn.query(`SHOW INDEX FROM ${table} WHERE Key_name='${index}'`);
    if (!rows.length) await conn.query(`CREATE UNIQUE INDEX ${index} ON ${table} (${keys})`);
  }
}
module.exports=upgradeQA;
