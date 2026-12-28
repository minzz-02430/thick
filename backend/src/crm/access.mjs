import { actions, createModel, BANKS, BRANCHES, ROLE_LABELS, STAGES } from './domain.mjs';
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
  delete view.removedReceipts;
  for(const key of ['leads','activities','targets','tickets','renewals','org','classes','students','sessions','invoices','transactions','staff','shifts','proposals','classProposals']) {
    view[key]=data[key].filter(owns);
  }
  view.renewals=view.renewals.filter(row=>!row.studentId || view.students.some(s=>
    s.id===row.studentId && s.classId===row.classId && s.status==='Đang học'));
  if(!admin) {
    view.auditLog=[];
    delete view.goals;
    view.staff=view.staff.map(({salary,payroll,...member})=>member);
  }
  view.history=operations?data.history.map(month=>({...month,branches:month.branches.filter(owns)})):[];
  if(operations) {
    const rows=view.org;
    const total=rows.reduce((n,r)=>n+r.reports,0);
    const attended=rows.reduce((n,r)=>n+r.attended,0);
    const active=view.students.filter(s=>s.status==='Đang học' && s.classId).length;
    view.quality={attendance:total?Math.round(100*attended/total):0,
      retention:view.students.length?Math.round(100*active/view.students.length):0};
  }
  if(!operations) {
    for(const key of ['invoices','transactions','staff','shifts','classProposals'])view[key]=[];
    view.settings={...data.settings,bank:parent?data.settings.bank:{}};
  }
  if(!sales) {
    for(const key of ['leads','activities','targets','tickets','renewals','org','automations'])view[key]=[];
    if(parent) {
      view.students=data.students.filter(s=>s.parents?.includes(username)||s.parent===username).map(s=>({...s,parent:username,parentName:actor.name,phone:actor.phone}));
      const ids=new Set(view.students.map(s=>s.id));
      view.classes=data.classes.filter(c=>view.students.some(s=>s.classId===c.id && s.status==='Đang học'));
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
  view.lessons=role==='sales'?[]:data.lessons.filter(l=>parent ? l.done : classes.has(l.classId)).map(l=>parent?
    {...l,students:l.students.filter(row=>view.students.some(s=>row.studentId===s.id))}:l).filter(l=>!parent || l.students.length);
  view.students=view.students.map(({parents,previousGrades,...s})=>parent || admin ? {...s,previousGrades} : s);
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
  if(!operations) {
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
  if(action==='addStudent')ensure(a?.name?.trim() && (a.classId || BRANCHES.includes(a.branch)),400);
  if(['addClass','proposeClass'].includes(action))ensure(a?.name?.trim() && BRANCHES.includes(a.branch) && Number.isSafeInteger(+a.capacity) && +a.capacity>0,400);
  if(action==='addLead')ensure(typeof a.parent==='string' && a.parent.trim() && typeof a.phone==='string' && a.phone.trim(),400);
  if(action==='moveLead')ensure(STAGES.some(s=>s.id===b) && (!c || view.classes.some(k=>k.id===c && k.branch===view.leads.find(l=>l.id===a)?.branch)),400);
  if(action==='addLead')ensure(!view.leads.some(l=>l.phone.replace(/\D/g,'')===a.phone.replace(/\D/g,'')),409,'Số điện thoại này đã có trong CRM.');
  if(action==='addActivity')ensure(a && typeof a.title==='string' && a.title.trim(),400);
  if(action==='addTask')ensure(['high','normal','low'].includes(a.priority) && a.title?.trim()&&Number.isFinite(Date.parse(a.due)),400);
  if(action==='toggleAutomation')ensure(['admin','manager','sales'].includes(actor.role));
  if(action==='addTicket')ensure(a && typeof a.content==='string' && a.content.trim(),400);
  if(action==='assignStudentClass'&&b)ensure(visible('classes',b));
  
  if(action==='setTarget')ensure(actor.role==='admin' && BRANCHES.includes(a) && [b,c].every(n=>Number.isSafeInteger(n)&&n>=0),400);
  if(action==='scheduleRenewal'){
    ensure(visible('students',a) && typeof b==='string' && /^\d{4}-\d{2}-\d{2}$/.test(b) &&
      Number.isFinite(Date.parse(b)) && new Date(b).toISOString().slice(0,10)===b,400,'Ngày hết hạn không hợp lệ.');
  }
  if(action==='setRenewal')ensure(createModel(data,actor,revision).RENEWAL_STATUSES.includes(b),400);
  if(action==='startLesson')ensure(visible('classes',a));
  if(['removeTransaction','updateTransaction'].includes(action)){
    ensure(!view.transactions.find(t=>t.id===a).invoiceId && !b?.invoiceId,409,'Phiếu gắn với hóa đơn đã chốt. Không thể sửa hoặc xóa.');
  }
  if(action==='restoreTransaction'){
    const saved=data.removedReceipts?.find(x=>x.by===actor.username && x.row.id===a.id && x.until>Date.now());
    ensure(saved && !saved.row.invoiceId && (actor.role==='admin'||saved.row.branch===actor.branch)
      && !data.transactions.some(t=>t.id===a.id),409,'Không còn phiếu để hoàn tác.');
    args[0]=saved.row;
  }
  if(action==='addTransaction'){
    ensure(['income','expense'].includes(a.type) && BRANCHES.includes(a.branch),400);
    if(a.invoiceId){
      const i=view.invoices.find(i=>i.id===a.invoiceId);
      ensure(i?.dbId && i.status!=='paid' && a.type==='income' && a.branch===i.branch && (!a.studentId||a.studentId===i.studentId),409,'Hóa đơn không hợp lệ hoặc đã thanh toán.');
      args[0]={...a,studentId:i.studentId,studentName:i.student};
    }else if(a.type==='income'){
      const matches=view.students.filter(s=>a.studentId?s.id===a.studentId:s.name===a.studentName?.trim()&&s.branch===a.branch);
      if(a.category==='Học phí')ensure(matches.length===1,400,'Chọn học viên đã xếp lớp hoặc hóa đơn cần thu.');
      ensure(matches.length<2,400,'Học viên trùng tên. Hãy chọn theo mã.');
      if(matches.length)ensure(matches[0].branch===a.branch && matches[0].classId && matches[0].status==='Đang học',409,'Cần xếp lớp đang học trước khi lập hóa đơn.');
    }
  }
  if(action==='saveSession'){
    const klass=view.classes.find(k=>k.id===a.classId);
    ensure(klass && a.branch===klass.branch,400);
    args[0]={id:a.id,classId:klass.id,branch:klass.branch,day:a.day,start:a.start,end:a.end,room:a.room,teacher:klass.teacher};
  }
  if(action==='saveSession' && a.id)ensure(visible('sessions',a.id));
  if(action==='assignShift')ensure(view.staff.some(s=>s.id===args[3]&&s.branch===a) &&
    Number.isInteger(b)&&b>=0&&b<=6 && Number.isInteger(c)&&c>=0&&c<=2,400);
  if(action==='importStaff')ensure(Array.isArray(a) && BRANCHES.includes(b) && (actor.role==='admin'||actor.branch===b));
  if(action==='addProposal')ensure(view.classes.some(k=>k.id===a.classId) && typeof a.type==='string' && typeof a.room==='string' &&
    Number.isInteger(a.day) && a.day>=0 && a.day<=6 && [a.start,a.end].every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) && a.start<a.end,400);
  if(action==='saveSettings'){
    ensure(['center','bank','toggles'].includes(a) && (actor.role==='admin'||(actor.role==='manager'&&a==='toggles')));
    ensure(b && typeof b==='object'&&!Array.isArray(b) && Object.keys(data.settings[a]).every(k=>typeof b[k]===typeof data.settings[a][k]),400);
    if(a==='bank')ensure(Object.hasOwn(BANKS,b.bankId) && /^\d{6,19}$/.test(b.accountNo) && b.accountName.trim().length>=3,400);
  }
  if(action==='saveLesson'){
    const lesson=view.lessons.find(l=>l.id===a);
    ensure(lesson.students.length,409,'Buổi này chưa có học viên để điểm danh.');
    ensure(!lesson.legacy,409,'Hồ sơ cũ chỉ dùng để tra cứu. Hãy tạo buổi học mới.');
    ensure(typeof c==='boolean' && Array.isArray(b) && b.length===lesson.students.length && new Set(b.map(s=>s.studentId)).size===b.length,400);
    ensure(c || !lesson.done,409,'Buổi đã gửi chỉ có thể cập nhật bằng cách gửi lại.');
    args[1]=b.map(s=>{
      const row=lesson.students.find(item=>item.studentId===s.studentId);
      const score=String(s.score??'').trim();
      const comment=s.status==='absent'?'':String(s.comment??'').trim();
      ensure(!c || s.status==='absent' || comment,400,'Cần nhận xét cho học viên có mặt hoặc đi muộn trước khi gửi.');
      ensure(row && s.studentId && ['present','late','absent'].includes(s.status) && comment.length<=500 &&
        (score==='' || (/^\d{1,2}(\.\d{1,2})?$/.test(score) && Number(score)<=10)),400,'Kiểm tra mã học viên, điểm 0–10 và nhận xét tối đa 500 ký tự.');
      return {...row,status:s.status,comment,score:s.status==='absent'?'':score};
    });
  }
  if(action==='addTicket' && actor.role!=='parent')ensure(['admin','sales','manager'].includes(actor.role));
  if(action==='addTicket' && actor.role==='parent'){
    ensure(['Xin nghỉ','Đổi lớp','Học phí','Khiếu nại','Phản hồi'].includes(a.type),400);
    const child=view.students.find(s=>s.id===a.studentId);
    ensure(child || (!view.students.length && ['Khiếu nại','Phản hồi'].includes(a.type)),400,'Vui lòng chọn đúng mã học viên.');
    if(a.type==='Xin nghỉ')ensure(child.status==='Đang học' && child.classId && visible('classes',child.classId),409,'Học viên chưa có lớp đang học.');
    args[0]={parent:actor.name,parentUser:actor.username,phone:actor.phone,
      type:a.type,content:a.content.trim(),channel:a.channel==='Chatbot'?'Chatbot':'Website',
      studentId:child?.id,student:child?.name||'—',branch:child?.branch||actor.branch||BRANCHES[0]};
  }
  if(action==='setTicket')ensure(Object.keys(b).every(k=>['status','owner','reply'].includes(k))&&['new','processing','done'].includes(b.status));
  if(action==='patchTask')ensure(Object.keys(b).every(k=>k==='status')&&(!b.status||['new','doing','done'].includes(b.status)));
  if(action==='openThread')ensure(view.accounts.some(x=>x.username===a));
  if(action==='payInvoice'){
    const invoice=data.invoices.find(i=>i.id===a);
    ensure(actor.role==='parent' && view.invoices.some(i=>i.id===a));
    if(invoice.parentUser!==actor.username)invoice.parentUser=actor.username;
  }
  const model=createModel(data,actor,revision,(message,status=403)=>ensure(false,status,message));
  model[action](...args);
  const next=model.snapshot();
  ensure(next!==data,409,'Thao tác không còn hợp lệ. Hãy tải lại dữ liệu.');
  if(data.removedReceipts || action==='removeTransaction'){
    next.removedReceipts=(data.removedReceipts||[]).filter(x=>x.until>Date.now() &&
      !(x.by===actor.username && (action==='removeTransaction'||action==='restoreTransaction')));
    if(action==='removeTransaction')next.removedReceipts.push({
      by:actor.username,until:Date.now()+300000,row:view.transactions.find(t=>t.id===a)
    });
  }
  // The caller locks the workspace revision until commit, including all enrollment paths.
  for(const k of next.classes.filter(k=>!data.classes.includes(k))){
    const previous=data.classes.find(p=>p.id===k.id);
    ensure(Number.isSafeInteger(k.capacity)&&k.capacity>0,400,'Sức chứa lớp không hợp lệ.');
    if(!previous || k.size>previous.size)ensure(k.size<=(previous?.capacity??k.capacity),409,'Lớp đã đủ sĩ số.');
  }
  for(const i of next.invoices.filter(i=>!data.invoices.includes(i))){
    const student=next.students.find(s=>s.id===i.studentId);
    ensure(i.dbId || (student?.classId && student.status==='Đang học' && student.branch===i.branch),409,'Cần xếp lớp trước khi lập hóa đơn.');
  }
  for(const slot of next.sessions.filter(s=>!data.sessions.includes(s))){
    ensure(Number.isInteger(slot.day)&&slot.day>=0&&slot.day<7 && typeof slot.room==='string' && slot.room.trim() &&
      [slot.start,slot.end].every(v=>typeof v==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)) && slot.start<slot.end,400,'Lịch học không hợp lệ.');
    ensure(!model.findConflicts(slot,next.sessions).length,409,'Trùng lịch lớp, phòng hoặc giáo viên.');
  }
  return next;
}
export {scope,actorFor,run};
