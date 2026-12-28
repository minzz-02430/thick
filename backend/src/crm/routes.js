const express=require('express');
const { pool }=require('../config/db');
const { authenticateToken,requireRole }=require('../middlewares/authMiddleware');
const { readData }=require('./data');
const { ensure }=require('./errors');
const { persist }=require('./persist');
const bcrypt=require('bcryptjs');
const { randomBytes }=require('node:crypto');
const router=express.Router();
router.use(authenticateToken);
router.post('/gemini',require('./gemini'));

async function dashboard(req,res) {
  const {scope,actorFor,run}=await import('./access.mjs');
  const command=req.method==='POST';
  const conn=await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[workspace]]=await conn.query('SELECT revision,extra FROM crm_workspace WHERE id=1'+(command?' FOR UPDATE':''));
    const revision=Number(workspace.revision);
    const data=await readData(conn,typeof workspace.extra==='string'?JSON.parse(workspace.extra):workspace.extra);
    const actor=actorFor(data,req.user.id);
    if(command && revision!==req.body?.revision){
      // An unrelated workspace edit need not interrupt reading an unchanged thread.
      const thread=data.threads.find(t=>t.id===req.body?.args?.[0]);
      ensure(req.body?.action==='markThreadSeen' && thread && thread.lastAt===req.body.seenThrough,
        409,'Dữ liệu đã thay đổi ở cửa sổ khác. Hãy thử lại.');
    }
    const next=command?run(data,actor,revision,req.body.action,req.body.args):data;
    if(command)await persist(conn,data,next,actor,revision,req.body.action);
    const view=scope(command?await readData(conn,next):next,actor);
    await conn.commit();
    res.json({status:'success',data:{actor,state:view,revision:revision+Number(command)}});
  }catch(error){
    await conn.rollback();
    if(error.code==='ER_LOCK_DEADLOCK'||error.code==='ER_LOCK_WAIT_TIMEOUT')error.statusCode=409;
    throw error;
  }finally{conn.release();}
}
router.get('/',dashboard);
router.post('/actions',dashboard);

router.patch('/users/:id',requireRole('admin'),async (req,res)=>{
  const id=Number(req.params.id);
  ensure(Number.isSafeInteger(id)&&id>0&&id!==req.user.id,400);
  const {role,status,reset}=req.body;
  let temp;
  if(req.body.studentId!==undefined){
    const studentId=Number(req.body.studentId);
    ensure(Number.isSafeInteger(studentId)&&studentId>0,400);
    const conn=await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[parent]]=await conn.execute("SELECT id FROM users WHERE id=? AND role='parent' AND status<>'locked' FOR UPDATE",[id]);
      const [[student]]=await conn.execute('SELECT branch FROM students WHERE id=?',[studentId]);
      ensure(parent && student,404,'Không tìm thấy phụ huynh hoặc học viên.');
      const [result]=await conn.execute('INSERT IGNORE INTO parent_student(parent_id,student_id) VALUES(?,?)',[id,studentId]);
      ensure(result.affectedRows===1,409,'Học viên này đã được liên kết.');
      await conn.execute("UPDATE users SET status='active',branch=COALESCE(branch,?) WHERE id=?",[student.branch || 'Nguyễn Chí Thanh',id]);
      await conn.execute('INSERT INTO audit_log(user_id,action) VALUES(?,?)',[req.user.id,'Liên kết phụ huynh #'+id+' với học viên #'+studentId]);
      await conn.commit();
    }catch(e){await conn.rollback();throw e;}
    finally{conn.release();}
  }else if(req.body.branch!==undefined){
    const {BRANCHES}=await import('./domain.mjs');
    ensure(BRANCHES.includes(req.body.branch),400);
    const [result]=await pool.execute(`UPDATE users SET branch=?,token_version=token_version+1
      WHERE id=? AND role IN ('manager','sales','assistant','tutor')
      AND NOT EXISTS (SELECT 1 FROM classes WHERE teacher_id=? AND status='active')`,[req.body.branch,id,id]);
    ensure(result.affectedRows===1,409,'Hãy bàn giao lớp đang dạy trước khi đổi cơ sở.');
  }else if(reset===true){
    temp='Hmt'+randomBytes(10).toString('hex')+'7';
    const [result]=await pool.execute('UPDATE users SET password_hash=?,must_change_password=1,token_version=token_version+1 WHERE id=?',[await bcrypt.hash(temp,10),id]);
    ensure(result.affectedRows===1,404);
  }else if(status){
    ensure(['locked','active'].includes(status),400);
    const [result]=await pool.execute('UPDATE users SET status=?,token_version=token_version+1 WHERE id=?',[status,id]);
    ensure(result.affectedRows===1,404);
  }else{
    ensure(['admin','manager','teacher','sales','assistant'].includes(role),400);
    const [result]=await pool.execute("UPDATE users SET role=?,token_version=token_version+1 WHERE id=? AND role NOT IN ('parent','student') AND (branch IS NOT NULL OR username LIKE 'demo.%' OR ?='admin')",[role==='teacher'?'tutor':role,id,role]);
    ensure(result.affectedRows===1,400,'Tài khoản cần được gán cơ sở trước khi đổi vai trò.');
  }
  res.json({status:'success',data:{temp}});
});
module.exports=router;
