import test from 'node:test'
import assert from 'node:assert/strict'
import {run,scope} from '../src/crm/access.mjs'
import {BRANCHES,monthKey} from '../src/crm/domain.mjs'
import {buildHistory, readData} from '../src/crm/data.js'

const [branch,other]=BRANCHES
const admin={role:'admin',username:'admin',name:'Admin'}
async function fixture(){
  const data=await readData({query:async()=>[[]]}, {})
  data.accounts=[admin]
  data.classes=['A','B'].map(id=>({id,name:id,branch,size:0,capacity:2,teacher:'GV'}))
  return data
}
const student={name:'An',classId:'A',branch,parentName:'PH',phone:''}
const conflict=error=>error.statusCode===409

test('TC-01/02: posted receipts immutable, payments require a class',async()=>{
  const d=await fixture()
  d.transactions=[{id:'PT',branch,invoiceId:'HD',amount:1200000}]
  d.students=[{id:'S',branch,status:'Đang học'}]
  assert.throws(()=>run(d,admin,1,'updateTransaction',['PT',{branch,amount:850000}]),conflict)
  assert.throws(()=>run(d,admin,1,'removeTransaction',['PT']),conflict)
  assert.throws(()=>run(d,admin,1,'addTransaction',[{branch,type:'income',amount:350000,studentId:'S'}]),conflict)
})
test('ĐT-01/03: distinct roster IDs, no draft or namesake disclosure',async()=>{
  let d=await fixture()
  for(const rev of [1,2])d=run(d,admin,rev,'addStudent',[student])
  const [lesson]=d.lessons
  assert.equal(lesson.students.length,2)
  const parent={username:'ph',role:'parent',branch}
  d.students[0].parent='ph'
  assert.deepEqual(scope(d,parent).lessons,[])
  const rows=lesson.students.map((s,i)=>({...s,status:'late',comment:'Đã làm bài',score:String(8+i)}))
  assert.throws(()=>run(d,admin,3,'saveLesson',[lesson.id,[rows[0],rows[0]],true]))
  d=run(d,admin,3,'saveLesson',[lesson.id,rows,true])
  const visible=scope(d,parent).lessons[0].students
  assert.equal(visible.length,1)
  assert.equal(visible[0].studentId,d.students[0].id)
  assert.equal(visible[0].status,'late')
  assert.equal(visible[0].score,'9')
})
test('ĐT-04: adding, transferring, reactivation and conversion respect capacity',async()=>{
  let d=await fixture()
  for(const rev of [1,2])d=run(d,admin,rev,'addStudent',[student])
  d=run(d,admin,3,'addStudent',[{...student,classId:'B'}])
  d=run(d,admin,4,'addStudent',[{...student,status:'Bảo lưu'}])
  d.leads=[{id:'L',stage:'new',student:'An',value:1,branch}]
  for(const [action,args] of [['addStudent',[student]],['assignStudentClass',[d.students[1].id,'A']],
    ['setStudentStatus',[d.students[0].id,'Đang học']],['moveLead',['L','enrolled','A']]])
    assert.throws(()=>run(d,admin,5,action,args),conflict)
})
test('ĐT-05: reject overlapping teacher or room but accept adjacent periods',async()=>{
  const slot={classId:'A',day:1,start:'14:00',end:'15:00',room:'P.202',branch}
  const d=run(await fixture(),admin,1,'saveSession',[slot])
  const save=values=>run(d,admin,2,'saveSession',[{...slot,classId:'B',...values}])
  assert.throws(()=>save({teacher:'fake',room:'P.203'}),conflict)
  d.classes[1].teacher='GV2'
  assert.throws(()=>save({room:' p.202 '}),conflict)
  assert.equal(save({start:'15:00',end:'16:00'}).sessions.length,2)
})
test('BC-01: Vietnam month boundary, historical branch and scoped attendance',async()=>{
  const d=await fixture()
  const now=Date.parse('2026-12-31T17:30:00Z')
  d.students=[{branch,status:'Đang học',createdAt:now-86400000,changes:[{at:now,branch:other,status:'Đang học'}]}]
  d.transactions=[{at:now,branch,type:'income',amount:350000},{at:now-86400000,branch:other,type:'expense',amount:175000}]
  d.history=buildHistory(d,BRANCHES,monthKey,now)
  assert.equal(d.history[4].branches[1].students,1)
  Object.assign(d.org[0],{reports:4,attended:3})
  Object.assign(d.org[1],{reports:5,attended:0})
  const view=scope(d,{role:'manager',branch,username:'m'})
  assert.equal(view.history.length,6)
  assert.equal(view.history[5].label,'01/2027')
  assert.deepEqual(view.history[5].branches,[{branch,students:1,income:350000,expense:0}])
  assert.equal(view.quality.attendance,75)
})
test('Imported staff are unique within each file and branch',async()=>{
  const staff={name:'Lan',phone:'0901234567'}
  let d=run(await fixture(),admin,1,'importStaff',[[staff,staff,{...staff,phone:'090 123 4567'}],branch])
  d=run(d,admin,2,'importStaff',[[staff],branch])
  assert.equal(d.staff.length,1)
  assert.throws(()=>run(d,{...admin,role:'manager',branch},3,'importStaff',[[staff],other]))
})
test('Renewal dates are validated and history survives a study pause',async()=>{
  let d=run(await fixture(),admin,1,'addStudent',[student])
  const child=d.students[0].id
  assert.throws(()=>run(d,admin,2,'scheduleRenewal',[child,'2027-02-29']))
  d=run(d,admin,2,'scheduleRenewal',[child,'2027-02-28'])
  d=run(d,admin,3,'setRenewal',[d.renewals[0].id,'Đã liên hệ'])
  d=run(d,admin,4,'setStudentStatus',[child,'Bảo lưu'])
  assert.equal(scope(d,admin).renewals.length,0)
  d=run(d,admin,5,'setStudentStatus',[child,'Đang học'])
  assert.equal(scope(d,admin).renewals[0].status,'Đã liên hệ')
})
test('Undo restores only the original unposted record, once, for the same account',async()=>{
  const d=await fixture()
  const row={id:'PC-1',branch,amount:110000,type:'expense'}
  d.transactions=[row]
  const deleted=run(d,admin,1,'removeTransaction',[row.id])
  assert.equal(scope(deleted,admin).removedReceipts,undefined)
  assert.throws(()=>run(deleted,{...admin,username:'another'},2,'restoreTransaction',[row]),conflict)
  const restored=run(deleted,admin,2,'restoreTransaction',[{...row,amount:22}])
  assert.equal(restored.transactions[0].amount,110000)
  assert.throws(()=>run(restored,admin,3,'restoreTransaction',[row]),conflict)
})
test('Unsupported bank settings cannot reach a payment screen',async()=>{
  const d=await fixture()
  const bank={bankId:'unknown',accountNo:'0000000000',accountName:'QA TEST'}
  assert.throws(()=>run(d,admin,1,'saveSettings',['bank',bank]),e=>e.statusCode===400)
  assert.equal(run(d,admin,1,'saveSettings',['bank',{...bank,bankId:'BIDV'}]).settings.bank.bankId,'BIDV')
})
test('Managers can maintain staff without seeing or overriding approved salaries',async()=>{
  const manager={role:'manager',branch,username:'manager',name:'Manager'}
  let d=run(await fixture(),manager,1,'addStaff',[{branch,name:'An',salary:12}])
  const id=d.staff[0].id
  assert.equal(d.staff[0].salary,0)
  assert.throws(()=>run(d,admin,2,'approvePayroll',[[id]]),conflict)
  d=run(d,admin,2,'updateStaff',[id,{salary:12000000}])
  d=run(d,admin,3,'approvePayroll',[[id]])
  d=run(d,manager,4,'updateStaff',[id,{name:'Bình',salary:1}])
  assert.equal(d.staff[0].salary,12)
  assert.equal(d.staff[0].payroll,'Đã duyệt')
  assert.equal(scope(d,manager).staff[0].salary,undefined)
  d=run(d,admin,5,'updateStaff',[id,{salary:14000000}])
  assert.equal(d.staff[0].payroll,'Chờ duyệt')
})
test('A transfer does not move a paid invoice or its receipt to the new branch',async()=>{
  const rows=[
    ['students',{id:1,name:'QA',branch:other}],
    ['classes',{id:2,branch,name:'Original class',status:'active'}],
    ['contracts',{id:3,student_id:1,class_id:2}],
    ['invoices',{id:4,contract_id:3,invoice_number:'I-1',status:'paid',amount_paid:'300000',paid_at:'2026-12-15 10:00:00'}],
  ].map(([entity,record])=>({entity,record}))
  const d=await readData({query:async()=>[rows]},{
    transactions:[{id:'P1',invoiceId:'I-1',type:'income',amount:999,branch:other}],
  })
  const original=scope(d,{role:'manager',branch,username:'m'})
  const transferred=scope(d,{role:'manager',branch:other,username:'n'})
  assert.equal(original.invoices.length,1)
  assert.equal(original.transactions[0].amount,300000)
  assert.equal(original.transactions[0].at,original.invoices[0].paidAt)
  assert.equal(transferred.invoices.length,0)
  assert.equal(transferred.transactions.length,0)
})

test('Imported grade bands, 3 enrolled vs 20 seats, stale draft and partial history',async()=>{
  const grades=[6,6,6,9,7,10]
  const records={
    classes:['Toán 6A - nhóm nền tảng','Toán 9A - ôn thi vào 10','Nhóm nâng cao','Toán 10B'].map((name,i)=>({id:i+1,name,branch,status:'active'})),
    students:grades.map((grade,i)=>({id:i+1,name:'An',branch,grade:String(grade)})),
    enrollments:grades.map((_,i)=>({id:i+1,class_id:Math.max(1,i-1),student_id:i+1,status:'active'})),
    attendance_reports:[{id:1,enrollment_id:1,lesson_date:'2026-11-04',attendance_status:'late'}]
  }
  const rows=Object.entries(records).flatMap(([entity,list])=>list.map(record=>({entity,record})))
  const extra={classes:records.classes.map(k=>({id:'C-000'+k.id,group:'Khối 1–5',dbId:k.id,capacity:20})),
    lessons:[{id:'B1',classId:'C-0001',done:false,students:[
      {studentId:'HV-2026-0002',name:'Tên cũ',score:'8',comment:'Đã làm bài'},
      {studentId:'HV-2026-0004',name:'Đã chuyển lớp',score:'10'}
    ]}]}
  const d=await readData({query:async()=>[rows]},extra)
  assert.deepEqual(d.classes.map(c=>c.group),['Khối 6–9','Khối 6–9','Khối 6–9','Khối 10–12'])
  assert.deepEqual(d.org[0].groups,[0,5,1])
  assert.equal(d.classes[0].size,3)
  assert.equal(d.classes[0].capacity,20)
  const draft=d.lessons[0]
  assert.deepEqual(draft.students.map(s=>s.studentId),d.students.slice(0,3).map(s=>s.id))
  assert.deepEqual(draft.students.map(s=>s.score),['','8',''])
  assert.equal(draft.students[1].name,'An')
  assert.equal(d.lessons.find(l=>l.legacy).students.length,1)
})

test('Open roster tracks transfers, study pauses and return, without rewriting history',async()=>{
  let d=await fixture()
  d.classes[0].name='Toán 6A'
  d.classes[1].name='Toán 9A – ôn thi vào 10'
  let revision=0
  const apply=(action,...args)=>{d=run(d,admin,++revision,action,args)}
  apply('addStudent',student)
  const id=d.students[0].id
  assert.equal(d.students[0].grade,'Lớp 6')
  const l=d.lessons[0]
  assert.throws(()=>run(d,admin,2,'saveLesson',[l.id,l.students,true]),e=>e.statusCode===400)
  apply('saveLesson',l.id,[{...l.students[0],comment:'Đạt',score:'0'}],true)
  apply('startLesson','A')
  apply('assignStudentClass',id,'B')
  assert.equal(d.students[0].grade,'Lớp 9')
  const roster=k=>d.lessons.find(l=>l.classId===k && !l.done).students
  assert.equal(roster('A').length,0)
  assert.equal(roster('B').length,1)
  apply('setStudentStatus',id,'Bảo lưu')
  assert.equal(roster('B').length,0)
  apply('setStudentStatus',id,'Đang học')
  assert.equal(roster('B').length,1)
  assert.equal(d.lessons.find(row=>row.id===l.id).students[0].score,'0')
})

test('Absent students cannot receive a stale score or automatic praise',async()=>{
  let d=await fixture()
  d=run(d,admin,1,'addStudent',[student])
  const l=d.lessons[0]
  const absent={...l.students[0],status:'absent',comment:'Học tốt',score:'9'}
  d=run(d,admin,2,'saveLesson',[l.id,[absent],true])
  assert.equal(d.lessons[0].students[0].score,'')
  assert.equal(d.lessons[0].students[0].comment,'')
})

test('Parent requests use an authorized learner ID even for identical names and multiple branches',async()=>{
  const d=await fixture()
  const parent={username:'P',name:'PH',role:'parent',branch}
  const ticket={type:'Xin nghỉ',content:'Con ốm',student:'An',channel:'Chatbot'}
  const send=id=>run(d,parent,8,'addTicket',[{...ticket,studentId:id,student:'Sai tên'}])
  assert.throws(()=>send(undefined))
  d.classes[1].branch=other
  d.students=['1','2','3','4'].map(id=>({id,name:'An',status:'Đang học',parents:id==='3'?['Q']:['Q','P'],
    classId:id==='4'?null:id==='2'?'B':'A',branch:id==='2'?other:branch}))
  assert.throws(()=>send(undefined))
  assert.throws(()=>send('3'))
  assert.throws(()=>send('4'))
  assert.throws(()=>run(d,parent,8,'answerChat',['xin nghỉ']))
  const result=send('2')
  const [saved]=result.tickets
  assert.equal(saved.studentId,'2')
  assert.equal(saved.student,'An')
  assert.equal(saved.branch,other)
  assert.equal(saved.parentUser,'P')
  assert.equal(scope(result,{role:'manager',username:'M',branch}).tickets.length,0)
  assert.equal(scope(result,{role:'manager',username:'N',branch:other}).tickets.length,1)
  assert.equal(send('1').tickets[0].branch,branch)
})

test('FAQ and quick leave prompts never write tickets',async()=>{
  const {createModel}=await import('../src/crm/domain.mjs')
  const d=await fixture()
  const model=createModel(d,{role:'parent',username:'P'},1)
  for(const text of ['2 học sinh trùng tên thì sao khi đổi lớp?', 'Hai con cung ten?','Trùng họ và tên']){
    const answer=model.answerChat(text)
    assert.match(answer.reply,/mã học viên/)
    assert.equal(answer.type,undefined)
  }
  assert.equal(model.answerChat('Con tôi ốm, xin nghỉ học').type,'Xin nghỉ')
  assert.equal(model.snapshot(),d)
})
