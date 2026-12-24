const { ensure } = require('./errors');
const { days } = require('./data');
const { randomUUID } = require('node:crypto');

// Caller owns the transaction. Relational IDs come exclusively from TiDB.
async function persist(conn, before, after, actor, revision, action) {
  const sql = async (query, params=[]) => (await conn.execute(query,params))[0];
  const uid = name => after.accounts.find(a=>a.username===name)?.dbId;
  const klass = id => after.classes.find(c=>c.id===id);
  const student = id => after.students.find(s=>s.id===id);
  const modified = key => after[key].filter(r=>!before[key].includes(r));
  const old = (key,row) => before[key].find(t=>t.id===row.id);
  const added = key => modified(key).filter(r=>!old(key,r));
  for(const r of modified('leads')){
    const stage=({new:'new',contacted:'consulting',trial:'consulting',lost:'cancelled',enrolled:'converted'})[r.stage];
    if(!r.dbId) {
      const assigned=actor.role==='sales'?actor:after.accounts.find(a=>a.role==='sales'&&a.name===r.owner&&a.branch===r.branch);
      r.dbId=(await sql('INSERT INTO leads(fullname,phone,email,status,branch,assigned_to) VALUES(?,?,?,?,?,?)',
        [r.parent,r.phone,r.email||null,stage,r.branch,assigned?.dbId||null])).insertId;
    } else await sql('UPDATE leads SET status=? WHERE id=?',[stage,r.dbId]);
  }
  for(const c of added('classes')){
    const teacher=after.accounts.find(a=>a.role==='teacher' && a.branch===c.branch && a.name===c.teacher);
    c.teacherUser=teacher?.username || null;
    const course=await sql("INSERT INTO courses(name,fee) VALUES(?,0)",[c.name]);
    c.dbId=(await sql("INSERT INTO classes(course_id,teacher_id,name,status) VALUES(?,?,?,'active')",[course.insertId,teacher?.dbId||null,c.name])).insertId;
  }
  for(const s of modified('students')){
    const prior=old('students',s);
    if(!prior)s.dbId=(await sql('INSERT INTO students(name,grade,branch) VALUES(?,?,?)',[s.name,s.grade||null,s.branch])).insertId;
    else await sql('UPDATE students SET grade=?,branch=? WHERE id=?',[s.grade||null,s.branch,s.dbId]);
    if(!prior||prior.classId!==s.classId||prior.status!==s.status){
      if(prior?.classId)await sql("UPDATE enrollments SET status='withdrawn' WHERE student_id=? AND class_id=?",[s.dbId,klass(prior.classId).dbId]);
      if(s.classId && s.status==='Đang học')await sql("INSERT INTO enrollments(student_id,class_id,status) VALUES(?,?,'active') ON DUPLICATE KEY UPDATE status='active'",[s.dbId,klass(s.classId).dbId]);
    }
  }
  for(const s of modified('sessions')){
    const args=[klass(s.classId).dbId,days[s.day],s.start,s.end,s.room];
    const previous=old('sessions',s);
    if(previous){
      s.dbId=previous.dbId;
      await sql("UPDATE schedules SET class_id=?,day_of_week=?,start_time=?,end_time=?,location=? WHERE id=?",[...args,s.dbId]);
    }else s.dbId=(await sql('INSERT INTO schedules(class_id,day_of_week,start_time,end_time,location) VALUES(?,?,?,?,?)',args)).insertId;
  }
  for(const s of before.sessions.filter(s=>!after.sessions.some(t=>t.id===s.id))){
    await sql("UPDATE schedules SET status='cancelled' WHERE id=?",[s.dbId]);
  }
  if(action==='saveLesson')for(const l of modified('lessons')){
    if(!l.done)continue;
    for(const item of l.students){
      const s=after.students.find(s=>s.classId===l.classId&&(item.studentId?s.id===item.studentId:s.name===item.name));
      if(!s)continue;
      const [e]=await sql("SELECT id FROM enrollments WHERE student_id=? AND class_id=? AND status='active' LIMIT 1",[s.dbId,klass(l.classId).dbId]);
      if(!e)continue;
      item.studentId=s.id;
      const status=item.status==='present'?'present':'absent';
      const [a]=await sql('SELECT id FROM attendance_reports WHERE enrollment_id=? AND schedule_id IS NULL AND lesson_date=CURRENT_DATE LIMIT 1',[e.id]);
      if(a)await sql('UPDATE attendance_reports SET attendance_status=?,note=?,reported_by=? WHERE id=?',[status,item.comment,actor.dbId,a.id]);
      else await sql('INSERT INTO attendance_reports(enrollment_id,lesson_date,attendance_status,note,reported_by) VALUES(?,CURRENT_DATE,?,?,?)',[e.id,status,item.comment,actor.dbId]);
      if(item.score!=='')await sql('INSERT INTO grades(enrollment_id,score,feedback,recorded_by) VALUES(?,?,?,?)',[e.id,Number(item.score),item.comment,actor.dbId]);
    }
  }
  for(const i of modified('invoices')){
    const prior=old('invoices',i);
    const s=student(i.studentId);
    const amount=i.sessions*i.unitPrice-i.deduction+i.extra;
    if(!prior && s?.classId){
      const contract=await sql("INSERT INTO contracts(student_id,class_id,contract_code,total_amount) VALUES(?,?,?,?)",
        [s.dbId,klass(s.classId).dbId,'CRM-'+randomUUID(),amount]);
      i.dbId=(await sql("INSERT INTO invoices(contract_id,invoice_number,amount_paid,payment_method,status) VALUES(?,?,?,'bank_transfer','pending')",
        [contract.insertId,i.id,amount])).insertId;
    } else if(prior?.dbId && i.status!==prior.status){
      const result=await sql("UPDATE invoices SET status=?,cashier_id=IF(?='paid',?,cashier_id) WHERE id=? AND status=?",
        [i.status,i.status,actor.dbId,prior.dbId,prior.status]);
      ensure(result.affectedRows===1,409);
      if(i.status==='paid'){
        const receipt=after.transactions.find(t=>t.invoiceId===i.id);
        ensure(receipt?.amount===amount,400,'Số tiền phải khớp với hóa đơn.');
        await sql("UPDATE contracts SET payment_status=IF(paid_amount+?>=total_amount,'paid','partially_paid'),paid_amount=paid_amount+? WHERE id=(SELECT contract_id FROM invoices WHERE id=?)",[amount,amount,i.dbId]);
      }
    }
  }
  for(const t of modified('tickets')){
    if(!old('tickets',t)){
      if(actor.role==='parent')t.dbId=(await sql('INSERT INTO customer_requests(user_id,type,description) VALUES(?,?,?)',
        [actor.dbId,({'Xin nghỉ':'leave_request','Đổi lớp':'class_change'})[t.type]||'complaint',t.content])).insertId;
    }else if(t.dbId){
      if(String(t.dbId).startsWith('t'))await sql('UPDATE support_tickets SET status=? WHERE id=?',[t.status==='done'?'resolved':'in_progress',t.dbId.slice(1)]);
      else await sql('UPDATE customer_requests SET status=? WHERE id=?',[t.status==='done'?'resolved':'processing',t.dbId]);
    }
  }
  for(const t of modified('tasks')){
    if(!old('tasks',t))t.dbId=(await sql('INSERT INTO tasks(title,description,due_date,priority,assigned_to,assigned_by) VALUES(?,?,?,?,?,?)',
      [t.title,t.description||'',new Date(t.due),t.priority,uid(t.assignee),actor.dbId])).insertId;
    else await sql('UPDATE tasks SET status=? WHERE id=?',[({new:'pending',doing:'doing',done:'completed'})[t.status],t.dbId]);
  }
  for(const t of added('threads')){
    t.dbId=(await sql('INSERT INTO threads(title,created_by) VALUES(?,?)',[t.title,actor.dbId])).insertId;
    for(const name of t.members)await sql('INSERT INTO thread_members(thread_id,user_id) VALUES(?,?)',[t.dbId,uid(name)]);
  }
  for(const m of added('messages')){
    const id=after.threads.find(t=>t.id===m.threadId).dbId;
    m.dbId=(await sql('INSERT INTO messages(thread_id,sender_id,body) VALUES(?,?,?)',[id,actor.dbId,m.text])).insertId;
    await sql('UPDATE threads SET updated_at=CURRENT_TIMESTAMP WHERE id=?',[id]);
  }
  for(const n of modified('notifications')){
    if(!old('notifications',n) && n.toUser && uid(n.toUser)){
      n.dbId=(await sql('INSERT INTO notifications(user_id,type,title,body) VALUES(?,?,?,?)',[uid(n.toUser),n.type,n.title,n.body||null])).insertId;
    }else if(n.dbId && n.read)await sql('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?',[n.dbId,actor.dbId]);
  }
  if(after.auditLog!==before.auditLog)await sql('INSERT INTO audit_log(user_id,action) VALUES(?,?)',[actor.dbId,after.auditLog[0].action.slice(0,250)]);
  const {accounts,org,targets,quality,history,auditLog,faqs,...extra}=after;
  const saved=await sql('UPDATE crm_workspace SET revision=revision+1,extra=? WHERE id=1 AND revision=?',[JSON.stringify(extra),revision]);
  ensure(saved.affectedRows===1,409);
}
module.exports={persist};
