
// Only explicitly listed non-secret columns can enter the dashboard model.
const fields = {
  "users": "id role username email name phone branch status must_change_password last_login_at",
  "students": "id name grade branch date_of_birth created_at",
  "parent_student": "student_id parent_id",
  "classes": "id name teacher_id status branch",
  "schedules": "id class_id day_of_week start_time end_time location status",
  "enrollments": "id student_id class_id status",
  "attendance_reports": "id enrollment_id lesson_date attendance_status note crm_lesson schedule_id",
  "grades": "id enrollment_id score feedback attendance_id recorded_at",
  "leads": "id fullname phone email status branch assigned_to created_at",
  "contracts": "id student_id class_id",
  "invoices": "id invoice_number contract_id status amount_paid created_at paid_at",
  "tasks": "id title description due_date priority status assigned_to assigned_by",
  "customer_requests": "id user_id description type status created_at",
  "support_tickets": "id parent_id subject description status created_at",
  "notifications": "id user_id type title body is_read created_at",
  "threads": "id title updated_at",
  "thread_members": "thread_id user_id",
  "messages": "id thread_id sender_id body created_at",
  "audit_log": "id user_id action created_at"
};
const query = Object.entries(fields).map(([table, cols]) => {
  const pairs = cols.split(' ').map(key => "'" + key + "', `" + key + "`").join(', ');
  return "SELECT '" + table + "' AS entity, JSON_OBJECT(" + pairs + ") AS record FROM `" + table + "`";
}).join(' UNION ALL ');
const ms = value => value ? new Date(String(value).replace(' ', 'T')+'Z').getTime() : null;
const uid = (prefix, id) => prefix + '-' + String(id).padStart(4, '0');
const roleOf = role => role === 'tutor' ? 'teacher' : role;

const ticketLabels = {leave_request:'Xin nghỉ',class_change:'Đổi lớp',complaint:'Khiếu nại'};
const days = ['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
const defaults = {
    faqs: [
      { id: 'F-1', cat: 'Chính sách', q: 'Con nghỉ học thì được học bù như thế nào?', a: 'Phụ huynh báo nghỉ trước giờ học ít nhất 2 tiếng. Trung tâm xếp học bù trong vòng 14 ngày tại lớp cùng trình độ.' },
      { id: 'F-2', cat: 'Học phí', q: 'Học phí được tính và đóng ra sao?', a: 'Học phí = số buổi × đơn giá − khấu trừ buổi nghỉ có phép + phụ phí tài liệu. Hóa đơn phát hành đầu tháng, hạn đóng ghi trên hóa đơn, thanh toán bằng VietQR hoặc tại quầy.' },
      { id: 'F-3', cat: 'Quy trình', q: 'Làm sao để đổi lớp hoặc đổi ca học?', a: 'Gửi yêu cầu đổi lớp qua cổng phụ huynh hoặc chatbot. Quản lý cơ sở phản hồi trong 24 giờ sau khi kiểm tra sĩ số và lịch phòng.' },
      { id: 'F-4', cat: 'Học vụ', q: 'Khi nào phụ huynh nhận được nhận xét buổi học?', a: 'Giáo viên điểm danh, nhập điểm và nhận xét trong vòng 24 giờ sau buổi học. Quá hạn, hệ thống tự cảnh báo quản lý cơ sở.' },
      { id: 'F-5', cat: 'Tuyển sinh', q: 'Trung tâm có cho học thử không?', a: 'Mỗi học sinh được học thử miễn phí 1 buổi và làm bài kiểm tra xếp lớp trước khi ghi danh.' },
    ],
    automations: [
      { id: 'KB-01', name: 'Nhắc học phí trước hạn', channel: 'ZNS', trigger: 'Trước hạn thanh toán 3 ngày', schedule: '09:00', enabled: false, sent: 0, template: 'Hòa Ma Toán kính gửi {phu_huynh}: học phí tháng {thang} của {hoc_sinh} là {so_tien}, hạn {han}. Thanh toán bằng VietQR trong cổng phụ huynh.' },
      { id: 'KB-02', name: 'Nhắc lịch học ngày mai', channel: 'SMS', trigger: 'Tối hôm trước buổi học', schedule: '20:00', enabled: false, sent: 0, template: 'HMT: {hoc_sinh} co buoi {lop} luc {gio} ngay mai tai {phong}. Bao nghi truoc gio hoc 2 tieng.' },
      { id: 'KB-03', name: 'Chúc mừng sinh nhật học viên', channel: 'ZNS', trigger: 'Đúng ngày sinh của học viên', schedule: '08:00', enabled: false, sent: 0, template: 'Hòa Ma Toán chúc {hoc_sinh} sinh nhật vui vẻ và học tốt! Tặng con 1 buổi học thử lớp chuyên đề.' },
    ],
  settings: {
    center: { name: 'HÒA MA TOÁN · Trung tâm Toán học', hotline: '', email: '', year: '2026 – 2027' },
    bank: { bankId: 'Techcombank', accountNo: '', accountName: '' },
    toggles: { feeReminder: false, lessonComment: false, weeklyReport: false, chatbot: true }
  }
};
const emptyLists = 'transactions activities proposals classProposals shifts renewals'.split(' ');

async function readData(conn, extra) {
  const { gradeNumber, groupForGrade, BRANCHES, GRADE_GROUPS, ROLE_LABELS, monthKey, remainingDays } = await import('./domain.mjs');
  const firstBranch = BRANCHES[0];
  const [rows] = await conn.query(query);
  const db = Object.fromEntries(Object.keys(fields).map(k => [k, []]));
  for (const {entity,record} of rows) db[entity].push(typeof record === 'string' ? JSON.parse(record) : record);
  for (const list of Object.values(db)) list.sort((a,b) => a.id - b.id);
  const accounts = db.users.map(u => ({
    dbId:u.id, username:u.username || u.email, name:u.name, email:u.email, phone:u.phone || '',
    role:roleOf(u.role), status:u.status, mustChange:!!u.must_change_password, lastLogin:ms(u.last_login_at),
    // The supplied demo seed has NULL branches. Do not grant unassigned staff global access.
    branch:u.branch || (u.role !== 'admin' && u.username?.startsWith('demo.') ? firstBranch : null)
  }));
  const user = id => accounts.find(row => row.dbId === id);
  const state = { ...structuredClone(defaults), ...Object.fromEntries(emptyLists.map(k=>[k,[]])), ...extra, accounts };
  // Rich fields (e.g. CRM stage, class capacity, task comments) live alongside relational IDs.
  function merge(key, records, map) {
    const stored = extra[key] || [];
    const data = records.map(row => {
      const old = stored.find(item => item.dbId === row.id);
      return map(row, old || {});
    }).filter(Boolean);
    state[key] = [...data, ...stored.filter(row => row.dbId == null)];
    return state[key];
  }
  const people = merge('students',db.students,(row,old)=>{
    const parents = db.parent_student.filter(p=>p.student_id === row.id).map(p=>user(p.parent_id)).filter(Boolean);
    const par = parents[0];
    return {status:'Đang học',...old,id:old.id || uid('HV-2026',row.id),dbId:row.id,name:row.name,
      grade:row.grade || '',branch:row.branch || firstBranch,parent:par?.username || null,
      parents:parents.map(p=>p.username), parentName:par?.name || old.parentName || '',phone:par?.phone || old.phone || '',
      createdAt:ms(row.created_at),birth:row.date_of_birth?.split('-').reverse().join('/') || old.birth || '—'};
  });
  const student = id => people.find(s=>s.dbId===id);
  const classes = merge('classes',db.classes.filter(c=>c.status!=='cancelled'),(row,old)=>{
    const tutor=user(row.teacher_id);
    return {capacity:20,...old,id:old.id||uid('C',row.id),dbId:row.id,name:row.name,
      teacher:tutor?.name || old.teacher || 'Chưa phân công',teacherUser:tutor?.username || old.teacherUser || null,
      branch:row.branch || old.branch || tutor?.branch || firstBranch,size:0};
  });
  const klass = id => classes.find(c=>c.dbId===id);
  for (const s of people) {
    const e = db.enrollments.find(e=>e.student_id === s.dbId && e.status==='active');
    s.previousGrades=db.grades.filter(g=>g.attendance_id==null && db.enrollments.some(e=>e.id===g.enrollment_id && e.student_id===s.dbId))
      .map(g=>({id:g.id,score:g.score,at:ms(g.recorded_at),feedback:g.feedback}));
    s.classId = klass(e?.class_id)?.id || (s.status==='Đang học'?null:s.classId) || null;
  }
  const rosters = new Map()
  for (const c of classes) {
    const active = people.filter(s => s.classId === c.id && s.status === 'Đang học')
    rosters.set(c.id, active)
    c.size = active.length
    // Imported SQL classes previously cached the first group regardless of grade.
    const groups = new Set(active.map(s => groupForGrade(gradeNumber(s.grade))).filter(Boolean))
    const inferred = groupForGrade(gradeNumber(c.name)) || (groups.size === 1 ? [...groups][0] : null)
    if (!c.group || c.id === uid('C', c.dbId)) c.group = inferred || 'Chưa phân khối'
  }
  merge('sessions',db.schedules.filter(r=>r.status==='active'),(r,old)=>{
    const c=klass(r.class_id);
    return c && {...old,dbId:r.id,id:old.id||uid('S',r.id),classId:c.id,day:days.indexOf(r.day_of_week),start:r.start_time.slice(0,5),
      end:r.end_time.slice(0,5),room:r.location||'',teacher:old.teacher||c.teacher,branch:c.branch};
  });
  // Read scheduled reports independently of the CRM drafts. Never guess which
  // lesson an older grade with no attendance link belongs to.
  const klassById = new Map(classes.map(c=>[c.id,c]))
  // Only open rosters follow current enrollment. Keep submitted history intact.
  state.lessons = (extra.lessons || []).filter(l=>!l.legacy).map(l=>{
    if (l.done || !rosters.has(l.classId)) return l
    const saved = new Map(l.students.map(row=>[row.studentId,row]))
    const students = rosters.get(l.classId).map(s=>({
      status:'present',score:'',comment:'',isNew:!saved.has(s.id),
      ...saved.get(s.id),studentId:s.id,name:s.name
    }))
    return {...l,teacher:klassById.get(l.classId).teacher,students}
  });
  const legacy=new Map();
  for(const r of db.attendance_reports){
    if(r.crm_lesson)continue;
    const e=db.enrollments.find(e=>e.id===r.enrollment_id);
    const c=klass(e?.class_id), s=student(e?.student_id);
    if(!c || !s)continue;
    const id='LT-'+c.id+'-'+(r.schedule_id||0)+'-'+r.lesson_date;
    if(!legacy.has(id))legacy.set(id,{id,legacy:true,classId:c.id,teacher:c.teacher,topic:'Điểm danh '+r.lesson_date,
      date:r.lesson_date,done:true,endedHoursAgo:0,students:[]});
    const g=db.grades.find(g=>g.attendance_id===r.id);
    legacy.get(id).students.push({studentId:s.id,name:s.name,status:r.attendance_status,score:String(g?.score??''),comment:r.note||''});
  }
  for (const c of classes) {
    if(state.lessons.some(l=>l.classId===c.id))continue;
    const students=rosters.get(c.id)
      .map(s=>({studentId:s.id,name:s.name,status:'present',score:'',comment:''}));
    state.lessons.push({id:'B-'+c.id, classId:c.id,topic:'Buổi học mới',teacher:c.teacher,endedHoursAgo:0,done:false,students});
  }
  state.lessons.push(...[...legacy.values()].sort((a,b)=>b.date.localeCompare(a.date)));
  state.renewals=state.renewals.map(row=>{
    if(!row.studentId)return row;
    const child=people.find(s=>s.id===row.studentId && s.classId===row.classId && s.status==='Đang học');
    if(!child)return row;
    return {...row,endsInDays:remainingDays(row.endDate),branch:child.branch,student:child.name,parent:child.parentName,phone:child.phone};
  });
  const stages={new:'new', consulting:'contacted', converted:'enrolled',cancelled:'lost'};
  merge('leads',db.leads,(r,old)=>({
    grade:'',student:'',course:'',channel:'',value:0,...old,id:old.id||uid('L',r.id),dbId:r.id,
    parent:r.fullname,phone:r.phone||'',email:r.email || '',branch:r.branch||firstBranch,owner:old.owner||user(r.assigned_to)?.name||'',
    stage:r.status==='consulting' && old.stage==='trial'?'trial':stages[r.status],daysAgo:Math.max(0,Math.floor((Date.now()-ms(r.created_at))/86400000))
  }));
  merge('invoices',db.invoices,(r,old)=>{
    const contract = db.contracts.find(c=>c.id===r.contract_id);
    const s=student(contract?.student_id);
    if(!s)return null;
    // A transfer changes the student's current branch, not the class on an existing contract.
    const courseClass=db.classes.find(k=>k.id===contract.class_id);
    const amount=Number(r.amount_paid),at=ms(r.created_at);
    return {month:monthKey(at),dueDate:at+7*86400000,...old,dbId:r.id,id:old.id||r.invoice_number,studentId:s.id,student:s.name,
      parent:s.parentName,parentUser:s.parent,branch:courseClass?.branch||s.branch,classLabel:courseClass?.name || '',
      sessions:1,unitPrice:amount,deduction:0,extra:0,status:r.status,paidAt:r.status==='paid'?(ms(r.paid_at)||old.paidAt||at):null};
  });
  for(const i of state.invoices.filter(i=>i.status==='paid')){
    const posted=state.transactions.find(t=>t.invoiceId===i.id);
    if(posted){
      Object.assign(posted,{amount:i.unitPrice,branch:i.branch,at:i.paidAt});
    }else state.transactions.push({
      id:'PT-'+i.id,type:'income',category:'Học phí',amount:i.unitPrice,at:i.paidAt,by:'Trung tâm',payer:i.parent,note:'Hóa đơn '+i.id,
      phone:'',studentId:i.studentId,studentName:i.student,classLabel:i.classLabel,method:'',reference:i.id,branch:i.branch,invoiceId:i.id});
  }
  const support=db.support_tickets.map(r=>({...r,id:'t'+r.id,user_id:r.parent_id,type:r.subject}));
  merge('tickets',[...db.customer_requests,...support],(r,old)=>{
    const owner=user(r.user_id);
    return {student:'',channel:'Website',reply:'',owner:'Chưa phân công',...old,id:old.id||'CS-'+r.id,dbId:r.id,
      parent:owner?.name || '',parentUser:owner?.username,phone:owner?.phone || '',branch:(old.studentId && old.branch)||owner?.branch||firstBranch,
      content:r.description,type:old.type||ticketLabels[r.type]||r.type,
      hoursAgo:Math.floor((Date.now()-ms(r.created_at))/3600000),
      status:({pending:'new',open:'new',processing:'processing',in_progress:'processing',resolved:'done',closed:'done'})[r.status]};
  });
  merge('tasks',db.tasks,(r,old)=>({comments:[],...old,id:old.id||uid('CV',r.id),dbId:r.id,title:r.title,
    description:r.description||'',assignee:user(r.assigned_to)?.username,assigner:user(r.assigned_by)?.username,
    branch:user(r.assigned_to)?.branch,priority:r.priority,due:ms(r.due_date),
    status:({pending:'new',doing:'doing',completed:'done',rejected:'rejected'})[r.status]}));
  merge('threads',db.threads,(r,old)=>({seen:{},...old,id:old.id||uid('TH',r.id),dbId:r.id,title:r.title,
    members:db.thread_members.filter(m=>m.thread_id===r.id).map(m=>user(m.user_id)?.username),lastAt:ms(r.updated_at)}));
  merge('messages',db.messages,(r,old)=>({...old,id:old.id||uid('M',r.id),dbId:r.id,
    threadId:state.threads.find(t=>t.dbId===r.thread_id)?.id,from:user(r.sender_id)?.username,text:r.body,at:ms(r.created_at)}));
  merge('notifications',db.notifications,(r,old)=>({...old,id:old.id||uid('TB',r.id),dbId:r.id,
    toUser:user(r.user_id)?.username,type:r.type,title:r.title,body:r.body,read:!!r.is_read,at:ms(r.created_at)}));
  state.auditLog=[...db.audit_log.slice(-200).reverse().map(a=>({at:ms(a.created_at),who:user(a.user_id)?.name,role:user(a.user_id)?.role,action:a.action}))];
  if(state.staff)state.staff=state.staff.map(member=>{
    const linked=accounts.find(a=>uid('NS',a.dbId)===member.id);
    return linked ? {...member,branch:linked.branch} : member;
  });
  if(!state.staff)state.staff=accounts.filter(a=>['teacher','manager','assistant','sales'].includes(a.role)).map(a=>({
    id:uid('NS',a.dbId),name:a.name,role:ROLE_LABELS[a.role],branch:a.branch,phone:a.phone,contract:'',joined:'',status:'Đang làm việc',
    checkIn:'—',sessions:0,kpi:0,salary:0,payroll:'Chưa thiết lập'}));
  state.org=BRANCHES.map(branch=>{
    const active=people.filter(s=>s.branch===branch && s.status==='Đang học')
    const groups=GRADE_GROUPS.map(label=>active.filter(s=>
      (groupForGrade(gradeNumber(s.grade)) || klassById.get(s.classId)?.group)===label).length)
    return {branch,classes:classes.filter(c=>c.branch===branch).length,groups,
      unclassified:active.length-groups.reduce((sum,count)=>sum+count,0)}
  });
  state.targets=BRANCHES.map(branch=>({branch,target:null,revenue:null,...state.goals?.[branch],
    actual:state.leads.filter(l=>l.branch===branch&&l.stage==='enrolled').length}));
  const enrollmentBranch=new Map(db.enrollments.map(e=>[e.id,klass(e.class_id)?.branch]));
  for(const row of state.org){
    const reports=db.attendance_reports.filter(r=>enrollmentBranch.get(r.enrollment_id)===row.branch);
    row.reports=reports.length;
    row.attended=reports.filter(r=>['present','late'].includes(r.attendance_status)).length;
  }
  state.quality={};
  state.history=buildHistory(state,BRANCHES,monthKey);
  return state;
}
function buildHistory(state,branches,monthKey,now=Date.now()){
  const offset=7*3600000;
  const local=new Date(now+offset);
  return Array.from({length:6},(_,index)=>{
    const end=Date.UTC(local.getUTCFullYear(),local.getUTCMonth()+index-4,1)-offset;
    const label=monthKey(end-1);
    const rows=branches.map(branch=>({branch,students:0,income:0,expense:0}));
    for(const s of state.students){
      if(s.createdAt>=end)continue;
      const snapshot=s.changes?.find(change=>change.at>=end) || s;
      const row=rows.find(r=>r.branch===snapshot.branch);
      if(row && snapshot.status==='Đang học')row.students++;
    }
    for(const t of state.transactions){
      if(monthKey(t.at)!==label)continue;
      const row=rows.find(r=>r.branch===t.branch);
      if(row && ['income','expense'].includes(t.type))row[t.type]+=Number(t.amount);
    }
    return {label,branches:rows};
  });
}
module.exports={ readData, days, buildHistory };
