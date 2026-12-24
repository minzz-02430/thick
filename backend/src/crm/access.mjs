import { actions, createModel, BRANCHES, ROLE_LABELS, STAGES } from './domain.mjs';
import { ensure } from './errors.js';
function actorFor(data, id) {
  const actor = data.accounts.find(a => a.dbId === id);
  ensure(actor && actor.status === 'active' && !actor.mustChange, 403);
  ensure(Object.hasOwn(ROLE_LABELS,actor.role),403,'Tài khoản này chưa có cổng làm việc. Học sinh vui lòng dùng tài khoản phụ huynh.');
  ensure(actor.role === 'admin' || actor.role === 'parent' || actor.branch,403,'Tài khoản chưa được gán cơ sở.');
  return actor;
}
function scope(data, actor) {
  const {role, username, branch} = actor;
  const admin=role==='admin', operations=admin||role==='manager', sales=operations||role==='sales';
  const teacher=['teacher','assistant'].includes(role), parent=role==='parent';
  const owns = row => admin || (branch && row.branch===branch);
  const view = {...data};
  for(const key of ['leads','activities','targets','tickets','renewals','org','classes','students','sessions','invoices','transactions','staff','shifts','proposals','classProposals']) {
    view[key]=data[key].filter(owns);
  }
  if(!admin) {view.auditLog=[];view.history=[];}
  if(!operations) {
    for(const key of ['invoices','transactions','staff','shifts','classProposals'])view[key]=[];
    view.settings={...data.settings,bank:parent?data.settings.bank:{}};
  }
  if(!sales) {
    for(const key of ['leads','activities','targets','tickets','renewals','org','automations'])view[key]=[];
    if(parent) {
      view.students=data.students.filter(s=>s.parents?.includes(username)||s.parent===username).map(s=>({...s,parent:username,parentName:actor.name,phone:actor.phone}));
      const ids=new Set(view.students.map(s=>s.id));
      view.classes=data.classes.filter(c=>view.students.some(s=>s.classId===c.id));
      view.invoices=data.invoices.filter(i=>ids.has(i.studentId)).map(i=>({...i,parentUser:username,parent:actor.name}));
      view.tickets=data.tickets.filter(t=>t.parentUser===username);
    } else if(teacher) {
      view.classes=view.classes.filter(c=>c.teacherUser===username);
      view.students=view.students.filter(s=>view.classes.some(c=>c.id===s.classId));
    }
  }
  const classes=new Set(view.classes.map(c=>c.id));
  view.sessions=data.sessions.filter(s=>classes.has(s.classId));
  view.proposals=view.proposals.filter(p=>operations||p.teacherUser===username);
  view.lessons=role==='sales'?[]:data.lessons.filter(l=>classes.has(l.classId)).map(l=>parent?
    {...l,students:l.students.filter(row=>view.students.some(s=>s.classId===l.classId && (row.studentId?row.studentId===s.id:s.name===row.name)))}:l);
  view.students=view.students.map(({parents,...s})=>s);
  const model=createModel(data,actor,0);
  view.notifications=model.notesFor();
  view.threads=model.threadsFor();
  view.messages=data.messages.filter(m=>view.threads.some(t=>t.id===m.threadId));
  view.tasks=data.tasks.filter(t=>[t.assigner,t.assignee].includes(username));
  if(!admin) {
    const contacts=new Set(createModel(view,actor,0).contactsFor().filter(a=>a.role!=='student').map(a=>a.username));
    view.accounts=data.accounts.filter(a=>contacts.has(a.username)||a.username===username)
      .map(({username,name,branch,role,status})=>({username,name,branch,role,status}));
  }
  if(!admin) {
    const enrolled=view.students.filter(s=>s.classId).length;
    view.quality={attendance:0,retention:view.students.length?Math.round(100*enrolled/view.students.length):0,target:0};
  }
  return view;
}
const targets={
  markRead:'notifications',toggleActivity:'activities',moveLead:'leads',setStudentStatus:'students',assignStudentClass:'students',
  decideClassProposal:'classProposals', updateStaff:'staff',removeStaff:'staff',removeSession:'sessions',saveLesson:'lessons',
  decideProposal:'proposals',setTicket:'tickets',removeTransaction:'transactions',updateTransaction:'transactions',payInvoice:'invoices',
  confirmInvoice:'invoices',sendMessage:'threads',markThreadSeen:'threads',patchTask:'tasks',removeShift:'shifts',setRenewal:'renewals'
};
function run(data,actor,revision,action,args) {
  ensure(actions.includes(action) && Array.isArray(args) && args.length<=6,400);
  const view=scope(data,actor);
  const [a,b,c]=args;
  const visible=(key,id)=>view[key].some(row=>row.id===id);
  if(targets[action])ensure(visible(targets[action],a));
  for(const obj of args) if(obj && typeof obj==='object'){
    ensure(!('dbId' in obj) && !Object.hasOwn(obj,'__proto__'),400);
    if(obj.branch)ensure(BRANCHES.includes(obj.branch) && (actor.role==='admin'||obj.branch===actor.branch));
    if(obj.classId)ensure(visible('classes',obj.classId));
    if(obj.studentId)ensure(visible('students',obj.studentId));
  }
  if(action==='addLead')ensure(typeof a.parent==='string' && a.parent.trim() && typeof a.phone==='string' && a.phone.trim(),400);
  if(action==='moveLead')ensure(STAGES.some(s=>s.id===b) && (!c || view.classes.some(k=>k.id===c && k.branch===view.leads.find(l=>l.id===a)?.branch)),400);
  if(action==='addLead')ensure(!view.leads.some(l=>l.phone.replace(/\D/g,'')===a.phone.replace(/\D/g,'')),409,'Số điện thoại này đã có trong CRM.');
  if(action==='addActivity')ensure(a && typeof a.title==='string' && a.title.trim(),400);
  if(action==='addTask')ensure(['high','normal','low'].includes(a.priority) && a.title?.trim()&&Number.isFinite(Date.parse(a.due)),400);
  if(action==='toggleAutomation')ensure(['admin','manager','sales'].includes(actor.role));
  if(action==='addTicket')ensure(a && typeof a.content==='string' && a.content.trim(),400);
  if(action==='assignStudentClass'&&b)ensure(visible('classes',b));
  
  if(action==='addTransaction' && a.invoiceId) ensure(visible('invoices',a.invoiceId) && view.invoices.some(i=>i.id===a.invoiceId && i.status!=='paid'));
  if(action==='saveSession' && a.id)ensure(visible('sessions',a.id));
  if(action==='assignShift')ensure(visible('staff',args[3]));
  if(action==='saveSettings'){
    ensure(['center','bank','toggles'].includes(a) && (actor.role==='admin'||(actor.role==='manager'&&a==='toggles')));
    ensure(b && typeof b==='object'&&!Array.isArray(b) && Object.keys(data.settings[a]).every(k=>typeof b[k]===typeof data.settings[a][k]),400);
    if(a==='bank')ensure(/^\d{6,19}$/.test(b.accountNo) && b.accountName.trim().length>=3,400);
  }
  if(action==='saveLesson'){
    const lesson=view.lessons.find(l=>l.id===a);
    ensure(Array.isArray(b) && b.length===lesson.students.length && b.every((s,i)=>s.name===lesson.students[i].name));
    args[1]=b.map((s,i)=>({...lesson.students[i],status:s.status,comment:String(s.comment??'').slice(0,2000),score:String(s.score??'')}));
  }
  if(action==='addTicket' && actor.role!=='parent')ensure(['admin','sales','manager'].includes(actor.role));
  if(action==='addTicket' && actor.role==='parent')args[0]={parent:actor.name,parentUser:actor.username,phone:actor.phone,
    type:a.type,content:a.content,channel:'Website',student:a.student,branch:actor.branch||view.students[0]?.branch||BRANCHES[0]};
  if(action==='setTicket')ensure(Object.keys(b).every(k=>['status','owner','reply'].includes(k))&&['new','processing','done'].includes(b.status));
  if(action==='patchTask')ensure(Object.keys(b).every(k=>k==='status')&&(!b.status||['new','doing','done'].includes(b.status)));
  if(action==='openThread')ensure(view.accounts.some(x=>x.username===a));
  if(action==='restoreTransaction')ensure(!data.transactions.some(t=>t.id===a.id) && (actor.role==='admin'||a.branch===actor.branch));
  if(action==='payInvoice'){
    const invoice=data.invoices.find(i=>i.id===a);
    ensure(actor.role==='parent' && view.invoices.some(i=>i.id===a));
    if(invoice.parentUser!==actor.username)invoice.parentUser=actor.username;
  }
  const model=createModel(data,actor,revision,message=>ensure(false,403,message));
  model[action](...args);
  const next=model.snapshot();
  ensure(next!==data,409,'Thao tác không còn hợp lệ. Hãy tải lại dữ liệu.');
  return next;
}
export {scope,actorFor,run};
