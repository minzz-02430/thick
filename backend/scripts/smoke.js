// Run manually against an initialized TiDB demo database. No fixture is committed.
const assert=require('node:assert/strict');
const { randomUUID }=require('node:crypto');
const bcrypt=require('bcryptjs');
const {pool}=require('../src/config/db');
const app=require('../app');
const {readData}=require('../src/crm/data');
async function smoke(){
 const {scope,actorFor}=await import('../src/crm/access.mjs');
 const conn=await pool.getConnection();
 const server=app.listen(0,'127.0.0.1');
 const get=pool.getConnection, execute=pool.execute;
 const marker=randomUUID(), password=randomUUID(), email=marker+'@example.invalid';
 try{
   await conn.beginTransaction();
   const data=await readData(conn,{});
   const parent=data.accounts.find(a=>a.role==='parent' && a.status==='active' && a.username.startsWith('demo.'));
   if(parent){
     const view=scope(data,actorFor(data,parent.dbId));
     assert(view.students.every(s=>s.parent===parent.username));
     assert(!view.leads.length && !view.staff.length && !view.auditLog.length);
     assert(!JSON.stringify(view).includes('password_hash'));
   }
   await conn.execute("INSERT INTO users(role,name,email,username,password_hash) VALUES('admin','CRM test',?,?,?)",[email,marker,await bcrypt.hash(password,10)]);
   // All requests share the same uncommitted transaction. The outer rollback owns cleanup.
   pool.execute=conn.execute.bind(conn);
   pool.getConnection=async()=>({query:conn.query.bind(conn),execute:conn.execute.bind(conn),beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release(){}});
   const base='http://127.0.0.1:'+server.address().port+'/api/v1';
   let cookie='';
   async function call(path,body,expected=200,method=body?'POST':'GET'){
     const response=await fetch(base+path,{method, headers:{cookie,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
     if(response.status!==expected)throw new Error('Status '+response.status+' '+path);
     if(response.headers.has('set-cookie'))cookie=response.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
     return (await response.json()).data;
   }
   await call('/crm',null,401);
   await call('/auth/login',{username:marker,password});
   assert(cookie.includes('hmt_access='));
   const initial=await call('/crm');
   assert(initial.actor.username===marker);
   await call('/auth/refresh',{});
   const req={revision:initial.revision,action:'addLead',args:[{parent:marker,student:'QA',phone:'0'+String(Date.now()).slice(-9),branch:initial.state.classes[0].branch,value:1}]};
   await call('/crm/actions',req);
   await call('/crm/actions',req,409);
   const current=await call('/crm');
   const lead=current.state.leads.find(l=>l.parent===marker);
   assert(lead);
   let dashboard=current;
   const perform=async(action,...args)=>{
     dashboard=await call('/crm/actions',{revision:dashboard.revision,action,args});
     return dashboard.state;
   };
   const assigned=await perform('addStudent',{name:marker, classId:initial.state.classes[0].id, parentName:'QA', phone:'',grade:'5'});
   const child=assigned.students.find(s=>s.name===marker);
   assert(child.dbId);
   await perform('moveLead',lead.id,'contacted');
   const enrolled=await perform('moveLead',lead.id,'enrolled',initial.state.classes[0].id,{student:'QA '+marker,fee:1200000});
   const invoice=enrolled.invoices.find(i=>i.student==='QA '+marker);
   assert(invoice.dbId && invoice.unitPrice===1200000);
   const paid=await perform('confirmInvoice',invoice.id);
   assert(paid.invoices.find(i=>i.id===invoice.id).status==='paid');
   console.log('PASS enrollment, invoice and receipt');
   const [parentFixture]=await conn.execute("INSERT INTO users(role,name,email,username,password_hash,status) VALUES('parent','QA',?,?,?,'pending')",['p'+email,'p'+marker,await bcrypt.hash(password,10)]);
   await call('/crm/users/'+parentFixture.insertId,{studentId:child.dbId},200,'PATCH');
   const reread=await call('/crm');
   assert(reread.state.students.find(s=>s.dbId===child.dbId).parent==='p'+marker);
   await call('/auth/login',{email:'p'+email,password});
   const limited=await call('/crm');
   assert(limited.state.students.length===1 && !limited.state.leads.length);
   await call('/crm/actions',{revision:limited.revision,action:'addLead',args:req.args},403);
   await call('/crm/actions',{revision:limited.revision,action:'addTicket',args:[{student:marker,type:'Xin nghỉ',content:'QA'}]});
   assert((await call('/crm')).state.tickets.length===1);
   console.log('PASS student, parent approval and scope, forbidden CRM write, support ticket');
   await call('/auth/login',{username:marker,password});
   await call('/auth/logout',{});
   console.log('PASS TiDB HTTP: unauthenticated, username login, cookies, CRM, refresh, write, stale revision, read back, logout');
 }catch(e){console.error('Smoke failed',e.name,e.code,e.message.startsWith('Status ')?e.message:'',e.stack?.split('\n').filter(s=>s.includes('smoke.js')).slice(0,2));process.exitCode=1;}
 finally{
   pool.getConnection=get; pool.execute=execute;
   await conn.rollback();conn.release();server.close();
   const [[row]]=await pool.execute('SELECT EXISTS(SELECT 1 FROM users WHERE email IN (?,?)) OR EXISTS(SELECT 1 FROM leads WHERE fullname=?) OR EXISTS(SELECT 1 FROM students WHERE name=?) AS found',[email,'p'+email,marker,marker]);
   assert.equal(Number(row.found),0);
   console.log('PASS rollback: no test account or test lead');
 }
}
smoke().finally(()=>pool.end());