const SESSION_START = Date.now()
const HOUR = 3600000
const DAY = 24 * HOUR

export const BRANCHES = ['Nguyễn Chí Thanh', 'Cầu Giấy', 'Hà Đông', 'Long Biên', 'Thanh Xuân']
export const CHANNELS = ['Facebook', 'Zalo', 'Website', 'Giới thiệu', 'Sự kiện']
export const GRADE_GROUPS = ['Khối 1–5', 'Khối 6–9', 'Khối 10–12']
// Parse grade labels, not room numbers, years or the target exam grade.
export function gradeNumber(label = '') {
  const text = String(label).trim()
  const match = text.replace(/vào\s+(?:lớp\s+)?10\b/gi, '').match(/(?:^|(?:lớp|toán|khối)\s+)(1[0-2]|[1-9])(?:[a-z]\d*)?(?=$|[\s–-])/i)
  if (match) return Number(match[1])
  if (/vào\s+(?:lớp\s+)?10\b/i.test(text)) return 9
  return null
}
export const groupForGrade = grade => grade == null ? null : GRADE_GROUPS[grade <= 5 ? 0 : grade <= 9 ? 1 : 2]

export const COURSES = [
  'Toán tư duy lớp 3',
  'Toán nâng cao lớp 5',
  'Toán 7 cơ bản',
  'Toán 8 nâng cao',
  'Luyện thi vào 10',
  'Toán 11 chuyên đề',
  'Luyện thi THPT QG',
]
export const PAYMENT_METHODS = ['Chuyển khoản / VietQR', 'Tiền mặt tại quầy', 'Thẻ / POS']
export const STUDENT_STATUSES = ['Đang học', 'Bảo lưu', 'Dừng học']
export const STAGES = [
  { id: 'new', label: 'Mới', tone: 'slate' },
  { id: 'contacted', label: 'Đã liên hệ', tone: 'blue' },
  { id: 'trial', label: 'Đã lên lịch test', tone: 'amber' },
  { id: 'enrolled', label: 'Đã nhập học', tone: 'green' },
  { id: 'lost', label: 'Thất bại', tone: 'red' },
]
export const DAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật']
export const ROOMS = ['P.101', 'P.102', 'P.201', 'P.202', 'P.301']
export const SLA_HOURS = 24
export const ROLE_LABELS = {
  admin: 'Ban giám đốc', manager: 'Quản lý cơ sở', teacher: 'Giáo viên', parent: 'Phụ huynh',
  sales: 'Tư vấn viên', assistant: 'Trợ giảng',
}
export const STAFF_ROLES = ['admin', 'manager', 'teacher', 'sales', 'assistant']
export const BANKS = {
  Vietcombank: '970436', MBBank: '970422', Techcombank: '970407', BIDV: '970418',
  VietinBank: '970415', ACB: '970416', TPBank: '970423', VPBank: '970432',
}

// Ma trận phân quyền: hành động nhạy cảm -> các vai trò được phép. Kiểm tra ở tầng store, không chỉ ở giao diện.
const RULES = {
  'account.manage': ['admin'],
  'settings.bank': ['admin'],
  'store.reset': ['admin'],
  'payroll.approve': ['admin'],
  'payroll.request': ['manager'],
  'invoice.confirm': ['admin', 'manager'],
  'invoice.pay': ['parent'],
  'finance.write': ['admin', 'manager'],
  'proposal.create': ['teacher', 'assistant'],
  'proposal.decide': ['admin', 'manager'],
  'class.create': ['admin'],
  'class.propose': ['manager'],
  'class.approve': ['admin'],
  'task.assign': ['admin', 'manager'],
  'lesson.write': ['admin', 'manager', 'teacher', 'assistant'],
  'staff.write': ['admin', 'manager'],
  'crm.write': ['admin', 'manager', 'sales'],
  'schedule.write': ['admin', 'manager'],
  'student.write': ['admin', 'manager', 'sales'],
  'ticket.manage': ['admin', 'manager', 'sales'],
  'support.write': ['admin', 'manager', 'sales'],
}

const invoice = (id, studentId, student, classLabel, branch, parent, parentUser, sessions, unitPrice, deduction, extra, dueInDays, more = {}) => ({
  id, studentId, student, classLabel, branch, parent, parentUser, month: monthKey(), sessions, unitPrice, deduction, extra,
  dueDate: Date.now() + dueInDays * DAY, status: 'pending', paidAt: null, remindedAt: null, ...more,
})

export function remainingDays(date, now = Date.now()) {
  return Math.floor(Date.parse(date)/DAY) - Math.floor((now+7*HOUR)/DAY)
}

export function monthKey(time = Date.now()) {
  const date = new Date(Number(time) + 7 * HOUR)
  return `${String(date.getUTCMonth() + 1).padStart(2, '0')}/${date.getUTCFullYear()}`
}


// Only business rules are shared. Each request gets its own model and actor.
export const actions = Object.freeze([
  "markRead",
  "markAllRead",
  "setTarget",
  "saveSettings",
  "addLead",
  "moveLead",
  "toggleActivity",
  "addActivity",
  "addStudent",
  "setStudentStatus",
  "assignStudentClass",
  "addClass",
  "proposeClass",
  "decideClassProposal",
  "addStaff",
  "updateStaff",
  "removeStaff",
  "approvePayroll",
  "requestPayrollApproval",
  "saveSession",
  "removeSession",
  "startLesson",
  "saveLesson",
  "addProposal",
  "decideProposal",
  "addTicket",
  "setTicket",
  "answerChat",
  "addTransaction",
  "removeTransaction",
  "remindInvoices",
  "payInvoice",
  "confirmInvoice",
  "openThread",
  "sendMessage",
  "markThreadSeen",
  "addTask",
  "patchTask",
  "assignShift",
  "removeShift",
  "importStaff",
  "updateTransaction",
  "restoreTransaction",
  "toggleAutomation",
  "scheduleRenewal",
  "setRenewal"
])
export function createModel(initial, actor, revision, denyHandler = () => {}) {
  let state = initial
  const commit = next => { state = next }
  const myBranch = () => actor?.branch || BRANCHES[0]

  function allowed(action) {
    if (actor?.readOnly) {
      denyHandler('Đang xem với tư cách vai trò khác: chế độ chỉ đọc.')
      return false
    }
    const roles = RULES[action]
    if (roles && !roles.includes(actor?.role)) {
      denyHandler('Tài khoản của bạn không có quyền thực hiện thao tác này.')
      return false
    }
    return true
  }

  // Ngoài Ban giám đốc, mọi vai trò chỉ ghi được dữ liệu thuộc cơ sở gắn trên tài khoản của mình.
  function owns(branch) {
    if (actor?.role === 'admin' || actor?.branch === branch) return true
    denyHandler('Bạn chỉ thao tác được dữ liệu của cơ sở mình.')
    return false
  }

  function update(recipe, { silent = false } = {}) {
    if (actor?.readOnly) {
      if (!silent) denyHandler('Đang xem với tư cách vai trò khác: chế độ chỉ đọc.')
      return false
    }
    commit(recipe(state))
    return true
  }

  // One revision per command keeps generated IDs identical across scoped views.
  const nextId = (_items, prefix) => prefix + '-' + (100000 + revision)
  const digits = text => String(text || '').replace(/\D/g, '')
  const nextStudentId = () => nextId([], 'HV-2026')

  // Chuẩn hóa số tiền nhập vào (hỗ trợ cả số nguyên/thập phân lẫn chuỗi có dấu chấm phân cách "12.000.000").
  const parseVndNumber = raw => {
    if (typeof raw === 'number') return raw
    const cleaned = String(raw ?? '').replace(/\./g, '').replace(/,/g, '.').replace(/[^\d.-]/g, '')
    return Number(cleaned) || 0
  }

  // ---- Thông báo và nhật ký ----
  const withNotes = (current, notes) => ({
    ...current,
    notifications: [
      ...notes.map((note, index) => ({ id: `TB-${revision}-${index}`, at: Date.now(), read: false, ...note })),
      ...current.notifications,
    ].slice(0, 120),
  })
  const withAudit = (current, action) => ({
    ...current,
    auditLog: [{ at: Date.now(), who: actor?.name || 'Hệ thống', role: actor?.role || 'system', action }, ...current.auditLog].slice(0, 200),
  })
  const pushNote = note => update(current => withNotes(current, [note]))

  function notesFor(who = actor, current = state) {
    if (!who) return []
    return current.notifications.filter(note => note.toUser
      ? note.toUser === who.username
      : note.toRole === who.role && (!note.branch || who.role === 'admin' || note.branch === who.branch))
  }
  const markRead = id => update(current => ({
    ...current, notifications: current.notifications.map(note => note.id === id ? { ...note, read: true } : note),
  }), { silent: true })
  const markAllRead = () => {
    const mine = new Set(notesFor().map(note => note.id))
    update(current => ({ ...current, notifications: current.notifications.map(note => mine.has(note.id) ? { ...note, read: true } : note) }), { silent: true })
  }

  function saveSettings(section, value) {
    if (section === 'bank' && !allowed('settings.bank')) return false
    return update(current => withAudit({ ...current, settings: { ...current.settings, [section]: value } }, `Cập nhật cài đặt: ${section}`))
  }

  // ---- Đồng bộ học viên <-> lớp học <-> sổ điểm danh & nhận xét ----
  function matchCourseAndClass(courseText = '', className = '') {
    const c = courseText.toLowerCase().trim()
    const k = className.toLowerCase().trim()
    if (gradeNumber(c) && gradeNumber(k)) return gradeNumber(c) === gradeNumber(k)
    if (!c || !k) return false
    if (c === k || k.includes(c) || c.includes(k)) return true
    if (c.includes('lớp 5') || c.includes('5a')) return k.includes('5')
    if (c.includes('lớp 3') || c.includes('3b')) return k.includes('3')
    if (c.includes('toán 7') || c.includes('7b')) return k.includes('7')
    if (c.includes('toán 8') || c.includes('8a')) return k.includes('8')
    if (c.includes('vào 10') || c.includes('lớp 9')) return k.includes('vào 10') || k.includes('9')
    if (c.includes('toán 11') || c.includes('11c')) return k.includes('11')
    if (c.includes('thpt') || c.includes('lớp 12')) return k.includes('thpt') || k.includes('12')
    return false
  }

  function findClassForLead(classes, item) {
    classes = classes.filter(c => c.size < c.capacity)
    // 1. Ưu tiên lớp khớp khóa học tại đúng cơ sở của lead
    const sameBranchCourse = classes.find(klass => klass.branch === item.branch && matchCourseAndClass(item.course, klass.name))
    if (sameBranchCourse) return sameBranchCourse
    // Dự phòng theo khối lớp tại cơ sở
    return classes.find(klass => klass.branch === item.branch && klass.group === item.grade)
      || classes.find(klass => klass.branch === item.branch)
      || null
  }

  function addStudentToClassLessons(lessons, classId, studentName, studentId, klass = null) {
    if (!classId || !studentName) return lessons
    const entry = { studentId, name: studentName, status: 'present', score: '', comment: '', isNew: true }
    const classLessons = lessons.filter(item => item.classId === classId)
    if (!classLessons.some(l => !l.done) && klass) {
      const roster = state.students.filter(s => s.classId === classId && s.status === 'Đang học' && s.id !== studentId)
      return [newLesson(klass, roster, entry), ...lessons]
    }
    return lessons.map(l => l.classId === classId && !l.done && !l.students.some(s => s.studentId === studentId)
      ? { ...l, students: [...l.students, entry] } : l)
  }

  function newLesson(klass, roster, extra) {
    const students = roster.map(s => ({studentId:s.id, name:s.name, status:'present', score:'', comment:''}))
    if (extra) students.push(extra)
    return {id:nextId([], 'B'), classId:klass.id, topic:'Buổi học ' + new Date().toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}),
      teacher:klass.teacher, endedHoursAgo:0, done:false, students}
  }

  function startLesson(classId) {
    const klass = state.classes.find(c => c.id === classId)
    if (!klass || !allowed('lesson.write') || !owns(klass.branch) || state.lessons.some(l=>l.classId===classId && !l.done)) return false
    const roster = state.students.filter(s=>s.classId===classId && s.status==='Đang học')
    if (!roster.length) return false
    return update(current=>({...current, lessons:[newLesson(klass,roster), ...current.lessons]}))
  }

  function removeStudentFromClassLessons(lessons, classId, studentId) {
    return lessons.map(l => l.classId === classId && !l.done
      ? {...l,students:l.students.filter(s=>s.studentId!==studentId)} : l)
  }

  function inferGradeLabel(course, group, className) {
    const grade = gradeNumber(className) || gradeNumber(course)
    return grade ? 'Lớp ' + grade : (group || '')
  }

  // ---- CRM ----
  const findDuplicateLead = phone => state.leads.find(item => digits(item.phone) === digits(phone) && digits(phone).length >= 9)

  function addLead(input) {
    if (!allowed('crm.write') || !owns(input.branch)) return null
    const rawVal = parseVndNumber(input.value)
    const valueMillions = rawVal >= 100000 ? Math.round(rawVal / 1e5) / 10 : (rawVal || 4.5)
    const item = { ...input, id: nextId(state.leads, 'L'), stage: 'new', daysAgo: 0, value: valueMillions }
    update(current => ({ ...current, leads: [item, ...current.leads] }))
    return item
  }

  const bumpOrg = (org, branch, group, delta = 1) => org.map(item => item.branch === branch
    ? { ...item, groups: item.groups.map((count, index) => index === Math.max(0, GRADE_GROUPS.indexOf(group)) ? count + delta : count) }
    : item)

  // Ghi danh: mã học viên là dữ liệu chủ (master data) nối lead → học viên → lớp học → sổ điểm danh/nhận xét → hóa đơn.
  function moveLead(leadId, stage, preferredClassId, details) {
    let item = state.leads.find(entry => entry.id === leadId)
    if (!item || item.stage === stage) return null
    if (!allowed('crm.write') || !owns(item.branch)) return false
    if (stage === 'enrolled' && !state.students.some(s=>s.leadId===leadId)) {
      const selected = preferredClassId ? state.classes.find(c=>c.id===preferredClassId) : findClassForLead(state.classes,item)
      if (!selected || selected.size>=selected.capacity) {
        denyHandler('Cần chọn lớp còn chỗ để ghi danh.',409)
        return false
      }
    }
    if (stage === 'enrolled' && details) {
      item = { ...item, student: String(details.student || '').trim(), value: Number(details.fee) / 1e6 }
    }
    if (stage === 'enrolled' && (!item.student?.trim() || !Number.isFinite(item.value) || item.value <= 0)) {
      denyHandler('Hãy nhập tên học viên và học phí trước khi ghi danh từng hồ sơ.')
      return false
    }
    let created = null
    update(current => {
      const next = { ...current, leads: current.leads.map(entry => entry.id === leadId ? { ...item, stage } : entry) }
      if (stage === 'enrolled' && !current.students.some(student => student.leadId === leadId)) {
        const studentId = nextStudentId(current.students)
        const matchedClass = (preferredClassId && current.classes.find(klass => klass.id === preferredClassId))
          || findClassForLead(current.classes, item)
        const classId = matchedClass?.id || null
        const classLabel = matchedClass?.name || item.course
        created = { studentId, invoiceId: nextId(current.invoices, 'HD'), classId, className: classLabel }
        const newStudent = {
          id: studentId,
          leadId,
          name: item.student,
          classId,
          branch: item.branch,
          parent: null,
          parentName: item.parent,
          phone: item.phone,
          birth: '—',
          grade: inferGradeLabel(item.course, item.grade, classLabel),
          status: 'Đang học',
          isNew: true,
        }
        next.students = [newStudent, ...current.students]
        if (classId) {
          next.classes = current.classes.map(klass => klass.id === classId
            ? { ...klass, size: klass.size + 1 }
            : klass)
          next.lessons = addStudentToClassLessons(current.lessons, classId, item.student, studentId, matchedClass)
        }
        next.invoices = [invoice(created.invoiceId, studentId, item.student, classLabel, item.branch, item.parent, null, 1, Math.round(item.value * 1e6), 0, 0, 7), ...current.invoices]
        next.targets = current.targets.map(target => target.branch === item.branch ? { ...target, actual: target.actual + 1 } : target)
        next.org = bumpOrg(current.org, item.branch, item.grade)
      }
      return next
    })
    return created
  }

  const toggleActivity = id => allowed('crm.write') && update(current => ({
    ...current, activities: current.activities.map(item => item.id === id ? { ...item, done: !item.done } : item),
  }))
  const addActivity = input => allowed('crm.write') && update(current => ({
    ...current, activities: [{ ...input, id: nextId(current.activities, 'A', 3), done: false }, ...current.activities],
  }))

  // ---- Học viên, lớp, nhân sự ----
  function addStudent({ name, classId, parentName, phone, birth, branch, grade, status = 'Đang học' }) {
    const klass = state.classes.find(item => item.id === classId)
    if (!allowed('student.write') || !owns(klass?.branch || branch)) return null
    const safeStatus = STUDENT_STATUSES.includes(status) ? status : 'Đang học'
    const id = nextStudentId(state.students)
    const cleanName = name.trim()
    const record = {
      id,
      name: cleanName,
      classId: classId || null,
      branch: klass?.branch || branch,
      parent: null,
      parentName: parentName.trim(),
      phone: phone.trim(),
      birth: birth || '—',
      grade: grade || inferGradeLabel(klass?.name, klass?.group, klass?.name),
      status: safeStatus,
      isNew: true,
    }
    const active = safeStatus === 'Đang học'
    const done = update(current => withAudit({
      ...current,
      students: [record, ...current.students],
      classes: active && classId ? current.classes.map(item => item.id === classId ? { ...item, size: item.size + 1 } : item) : current.classes,
      lessons: active && classId ? addStudentToClassLessons(current.lessons, classId, cleanName, id, klass) : current.lessons,
      org: bumpOrg(current.org, record.branch, klass?.group || GRADE_GROUPS[0]),
    }, `Thêm học viên ${record.name} (${id})`))
    return done ? record : null
  }

  // Cập nhật trạng thái học sinh (Đang học / Bảo lưu / Dừng học) và đồng bộ sĩ số lớp + sổ điểm danh.
  function setStudentStatus(studentId, status) {
    if (!STUDENT_STATUSES.includes(status)) return false
    const student = state.students.find(item => item.id === studentId)
    if (!student) return false
    if (!allowed('student.write') || !owns(student.branch)) return false
    const prevStatus = student.status || 'Đang học'
    if (prevStatus === status) return true
    const assigned = state.classes.find(k=>k.id===student.classId)
    if (status==='Đang học' && assigned && assigned.size>=assigned.capacity) {
      denyHandler('Lớp đã đủ sĩ số.',409)
      return false
    }
    const wasActive = prevStatus === 'Đang học'
    const nextActive = status === 'Đang học'
    const klass = student.classId ? state.classes.find(item => item.id === student.classId) : null
    return update(current => {
      let classes = current.classes
      let lessons = current.lessons
      if (student.classId && wasActive !== nextActive) {
        if (!nextActive) {
          classes = current.classes.map(item => item.id === student.classId ? { ...item, size: Math.max(0, item.size - 1) } : item)
          lessons = removeStudentFromClassLessons(current.lessons, student.classId, studentId)
        } else {
          classes = current.classes.map(item => item.id === student.classId ? { ...item, size: item.size + 1 } : item)
          lessons = addStudentToClassLessons(current.lessons, student.classId, student.name, studentId, klass)
        }
      }
      return withAudit({
        ...current,
        students: current.students.map(item => item.id === studentId ? { ...item, status } : item),
        classes,
        lessons,
      }, `Cập nhật trạng thái học viên ${student.name} (${student.id}): ${status}`)
    })
  }

  // Xếp lớp hoặc chuyển lớp cho học viên ngay tại mục Hồ sơ học viên -> tự động đồng bộ sĩ số lớp, sổ điểm danh và lịch sử chuyển lớp.
  function assignStudentClass(studentId, newClassId, reason = '') {
    const student = state.students.find(item => item.id === studentId)
    if (!student) return false
    const targetClass = newClassId ? state.classes.find(item => item.id === newClassId) : null
    if (!allowed('student.write') || !owns(student.branch) || !owns(targetClass?.branch || student.branch)) return false
    if (student.classId === (newClassId || null)) return true
    const oldClassId = student.classId
    const oldClass = oldClassId ? state.classes.find(item => item.id === oldClassId) : null
    const active = (student.status || 'Đang học') === 'Đang học'
    if (active && targetClass && targetClass.size >= targetClass.capacity) {
      denyHandler('Lớp đã đủ sĩ số.',409)
      return false
    }
    const transferEntry = {
      fromClassId: oldClassId || null,
      fromClassName: oldClass?.name || 'Chưa xếp lớp',
      toClassId: newClassId || null,
      toClassName: targetClass?.name || 'Chưa xếp lớp',
      reason: reason.trim(),
      at: Date.now(),
      by: actor?.name || 'Hệ thống',
    }
    return update(current => {
      let lessons = current.lessons
      let classes = current.classes
      if (active) {
        if (oldClassId) lessons = removeStudentFromClassLessons(lessons, oldClassId, studentId)
        if (newClassId) lessons = addStudentToClassLessons(lessons, newClassId, student.name, studentId, targetClass)
        classes = current.classes.map(klass => {
          if (klass.id === oldClassId) return { ...klass, size: Math.max(0, klass.size - 1) }
          if (klass.id === newClassId) return { ...klass, size: klass.size + 1 }
          return klass
        })
      }
      return withAudit({
        ...current,
        students: current.students.map(item => item.id === studentId
          ? {
            ...item,
            classId: newClassId || null,
            branch: targetClass ? targetClass.branch : item.branch,
            grade: gradeNumber(targetClass?.name) ? 'Lớp ' + gradeNumber(targetClass.name) : item.grade || targetClass?.group || '',
            transfers: [transferEntry, ...(item.transfers || [])],
          }
          : item),
        classes,
        lessons,
      }, `Chuyển lớp học viên ${student.name} (${student.id}): ${transferEntry.fromClassName} → ${transferEntry.toClassName}${transferEntry.reason ? ` (${transferEntry.reason})` : ''}`)
    })
  }

  function addClass({ name, group, teacher, branch, capacity }) {
    if (!allowed('class.create') || !owns(branch)) return null
    const record = { id: nextId([], 'C'), name: name.trim(), group, teacher, branch, size: 0, capacity: Number(capacity) || 18 }
    update(current => withAudit({
      ...current, classes: [...current.classes, record],
      org: current.org.map(item => item.branch === branch ? { ...item, classes: item.classes + 1 } : item),
    }, `Tạo lớp ${record.name}`))
    return record
  }

  // Quản lý cơ sở gửi đề xuất mở lớp -> Ban giám đốc duyệt mới tạo lớp chính thức.
  function proposeClass({ name, group, teacher, branch, capacity, note = '' }) {
    if (!allowed('class.propose') || !owns(branch)) return null
    const record = {
      id: nextId(state.classProposals || [], 'DML', 3),
      name: name.trim(),
      group,
      teacher,
      branch,
      capacity: Number(capacity) || 18,
      note: note.trim(),
      status: 'pending',
      proposedBy: actor.name,
      proposedUser: actor.username,
      at: Date.now(),
      decidedBy: '',
      decisionNote: '',
    }
    update(current => withAudit(withNotes({
      ...current,
      classProposals: [record, ...(current.classProposals || [])],
    }, [{
      toRole: 'admin',
      type: 'class-proposal',
      title: `Đề xuất mở lớp mới: ${record.name}`,
      body: `${actor.name} (${branch}) đề xuất mở lớp ${record.name} · GV ${teacher} · tối đa ${record.capacity} HS.`,
      tab: 'education',
    }]), `Đề xuất mở lớp ${record.name} (${record.id})`))
    return record
  }

  function decideClassProposal(id, approve, decisionNote = '') {
    if (!allowed('class.approve')) return { ok: false }
    const proposal = (state.classProposals || []).find(item => item.id === id)
    if (!proposal || proposal.status !== 'pending') return { ok: false }
    let createdClass = null
    const noteText = decisionNote.trim()
    update(current => {
      let classes = current.classes
      let org = current.org
      if (approve) {
        createdClass = {
          id: nextId([], 'C'),
          name: proposal.name,
          group: proposal.group,
          teacher: proposal.teacher,
          branch: proposal.branch,
          size: 0,
          capacity: proposal.capacity,
        }
        classes = [...current.classes, createdClass]
        org = current.org.map(item => item.branch === proposal.branch ? { ...item, classes: item.classes + 1 } : item)
      }
      return withAudit(withNotes({
        ...current,
        classes,
        org,
        classProposals: (current.classProposals || []).map(item => item.id === id
          ? {
            ...item,
            status: approve ? 'approved' : 'rejected',
            decidedBy: actor.name,
            decidedAt: Date.now(),
            decisionNote: noteText,
            createdClassId: createdClass?.id || null,
          }
          : item),
      }, [{
        toUser: proposal.proposedUser,
        type: 'class-proposal',
        title: approve ? `Đã duyệt mở lớp ${proposal.name}` : `Từ chối đề xuất mở lớp ${proposal.name}`,
        body: approve
          ? `Ban giám đốc (${actor.name}) đã duyệt mở lớp ${proposal.name} (${createdClass.id}) tại cơ sở ${proposal.branch}.`
          : `Ban giám đốc (${actor.name}) từ chối đề xuất mở lớp ${proposal.name}${noteText ? `: ${noteText}` : '.'}`,
        tab: 'education',
      }]), `${approve ? 'Duyệt' : 'Từ chối'} đề xuất mở lớp ${proposal.name} (${id})`)
    })
    return { ok: true, createdClass }
  }

  const normalizeSalary = raw => Number.isFinite(raw) && raw>0 ? (raw>=100000 ? Math.round(raw / 1e5) / 10 : raw) : 0
  function addStaff(input) {
    if (!allowed('staff.write') || !owns(input.branch)) return null
    const rawSalary = parseVndNumber(input.salary)
    // Hỗ trợ cả nhập theo đồng có định dạng ("12.000.000") lẫn nhập theo triệu đồng (12).
    const salaryMillions = actor.role==='admin' ? normalizeSalary(rawSalary) : 0
    const record = { ...input, id: nextId(state.staff, 'NS', 2), status: 'Đang làm việc', checkIn: '—', sessions: 0, kpi: 0, salary: salaryMillions, payroll: salaryMillions ? 'Chờ duyệt' : 'Chưa thiết lập' }
    update(current => withAudit({ ...current, staff: [...current.staff, record] }, `Thêm nhân sự ${record.name}`))
    return record
  }

  function updateStaff(id, input) {
    const existing = state.staff.find(item => item.id === id)
    if (!existing) return null
    const nextBranch = input.branch || existing.branch
    if (!allowed('staff.write') || !owns(existing.branch) || !owns(nextBranch)) return null
    const rawSalary = input.salary !== undefined ? parseVndNumber(input.salary) : existing.salary
    const salaryMillions = actor.role==='admin' && input.salary!==undefined ? normalizeSalary(rawSalary) : existing.salary
    const updatedRecord = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      role: input.role || existing.role,
      branch: nextBranch,
      phone: input.phone !== undefined ? input.phone.trim() : existing.phone,
      contract: input.contract || existing.contract,
      status: input.status || existing.status,
      joined: input.joined || existing.joined,
      salary: salaryMillions,
      payroll: salaryMillions===existing.salary ? existing.payroll : salaryMillions ? 'Chờ duyệt' : 'Chưa thiết lập',
    }
    const done = update(current => withAudit({
      ...current,
      staff: current.staff.map(item => item.id === id ? updatedRecord : item),
    }, `Cập nhật nhân sự ${updatedRecord.name} (${id})`))
    return done ? updatedRecord : null
  }

  function removeStaff(id) {
    const existing = state.staff.find(item => item.id === id)
    if (!existing) return false
    if (!allowed('staff.write') || !owns(existing.branch)) return false
    return update(current => withAudit({
      ...current,
      staff: current.staff.filter(item => item.id !== id),
      shifts: current.shifts.filter(shift => shift.staffId !== id),
    }, `Xóa nhân sự ${existing.name} (${id})`))
  }

  function approvePayroll(ids) {
    if (!allowed('payroll.approve')) return false
    if (!Array.isArray(ids) || !ids.length || new Set(ids).size!==ids.length ||
        !ids.every(id=>state.staff.some(s=>s.id===id && s.payroll==='Chờ duyệt' && s.salary>0))) return false
    const branches = [...new Set(state.staff.filter(item => ids.includes(item.id)).map(item => item.branch))]
    return update(current => withAudit(withNotes({
      ...current, staff: current.staff.map(item => ids.includes(item.id) ? { ...item, payroll: 'Đã duyệt' } : item),
    }, branches.map(branch => ({ toRole: 'manager', branch, type: 'payroll', title: 'Bảng lương đã được duyệt', body: `Ban giám đốc đã duyệt ${ids.length} phiếu lương.`, tab: 'hr' }))), `Duyệt ${ids.length} phiếu lương`))
  }

  function requestPayrollApproval() {
    if (!allowed('payroll.request')) return false
    return pushNote({ toRole: 'admin', type: 'payroll', title: 'Đề nghị duyệt bảng lương', body: `${actor.name} gửi bảng lương cơ sở ${actor.branch} chờ duyệt.`, tab: 'hr' })
  }

  // ---- Học vụ: quét xung đột lịch/phòng ----
  const minutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
  const overlaps = (a, b) => a.day === b.day && minutes(a.start) < minutes(b.end) && minutes(b.start) < minutes(a.end)

  function findConflicts(candidate, sessions = state.sessions) {
    return sessions
      .filter(item => item.id !== candidate.id && overlaps(item, candidate))
      .flatMap(item => {
        const found = []
        if (item.branch === candidate.branch && item.room.trim().toLowerCase() === candidate.room.trim().toLowerCase()) found.push({ kind: 'room', with: item })
        if (item.classId === candidate.classId || (item.teacher !== 'Chưa phân công' && item.teacher === candidate.teacher)) found.push({ kind: 'teacher', with: item })
        return found
      })
  }

  function freeRooms(candidate, sessions = state.sessions) {
    return ROOMS.filter(room => !sessions.some(item =>
      item.id !== candidate.id && item.branch === candidate.branch && item.room === room && overlaps(item, candidate)))
  }

  const scanConflicts = (sessions = state.sessions) => sessions.filter(item => findConflicts(item, sessions).length > 0)
  const saveSession = input => allowed('schedule.write') && owns(input.branch) && update(current => ({
    ...current,
    sessions: input.id
      ? current.sessions.map(item => item.id === input.id ? input : item)
      : [...current.sessions, { ...input, id: nextId(current.sessions, 'S', 2) }],
  }))
  const removeSession = id => allowed('schedule.write') && update(current => ({ ...current, sessions: current.sessions.filter(item => item.id !== id) }))

  // ---- Học vụ: SLA nhận xét 24h ----
  function lessonSla(lesson, now = Date.now()) {
    if (lesson.legacy) return { state:'done', label:'Dữ liệu lịch sử' }
    const elapsed = lesson.endedHoursAgo + (now - SESSION_START) / HOUR
    const left = SLA_HOURS - elapsed
    if (lesson.done) return { state: 'done', label: 'Đã ghi nhận', left }
    if (left <= 0) return { state: 'late', label: `Quá hạn ${Math.ceil(-left)} giờ`, left }
    if (left <= 6) return { state: 'risk', label: `Còn ${Math.max(1, Math.floor(left))} giờ`, left }
    return { state: 'ok', label: `Còn ${Math.floor(left)} giờ`, left }
  }

  // Gửi nhận xét: phụ huynh có tài khoản thấy ngay ở mục Kết quả và nhận thông báo.
  function saveLesson(id, students, done) {
    if (!allowed('lesson.write')) return false
    const lesson = state.lessons.find(item => item.id === id)
    if (!lesson || lesson.legacy) return false
    const klass = state.classes.find(item => item.id === lesson.classId)
    if (!klass) return false
    // Giáo viên chỉ nhập kết quả cho buổi mình dạy; quản lý chỉ trong cơ sở mình.
    if (['teacher', 'assistant'].includes(actor.role) ? klass.teacherUser !== actor.username : !owns(klass.branch)) {
      if (klass.teacherUser !== actor.username) denyHandler('Bạn chỉ nhập kết quả cho lớp mình phụ trách.')
      return false
    }
    const notes = done ? students.flatMap(entry => {
      const child = state.students.find(student => student.id === entry.studentId)
      return (child?.parents || (child?.parent ? [child.parent] : [])).map(toUser => ({
        toUser, type:'lesson', title:'Có nhận xét mới cho ' + child.name, body:klass.name + ': ' + lesson.topic, tab:'p-results'
      }))
    }) : []
    return update(current => withNotes({
      ...current, lessons: current.lessons.map(item => item.id === id ? { ...item, students, done, date:item.date || new Date(Date.now()+7*HOUR).toISOString().slice(0,10) } : item),
    }, notes))
  }

  // ---- Đề xuất dạy bù / dạy thay ----
  function addProposal(input) {
    if (!allowed('proposal.create')) return null
    const klass = state.classes.find(item => item.id === input.classId)
    const record = { ...input, id: nextId(state.proposals, 'DX', 3), teacher: actor.name, teacherUser: actor.username, branch: klass.branch, status: 'pending', at: Date.now(), note: '' }
    update(current => withNotes({ ...current, proposals: [record, ...current.proposals] }, [{
      toRole: 'manager', branch: klass.branch, type: 'proposal', title: `Đề xuất ${input.type.toLowerCase()} cần duyệt`,
      body: `${actor.name} · ${klass.name} · ${DAYS[input.day]} ${input.start}–${input.end}.`, tab: 'education',
    }]))
    return record
  }

  function decideProposal(id, approve, room) {
    if (!allowed('proposal.decide')) return { ok: false }
    const proposal = state.proposals.find(item => item.id === id)
    const klass = state.classes.find(item => item.id === proposal.classId)
    if (!owns(proposal.branch)) return { ok: false }
    const candidate = { classId: proposal.classId, day: proposal.day, start: proposal.start, end: proposal.end, room: room || proposal.room, teacher: proposal.teacher, branch: proposal.branch }
    if (approve) {
      const conflicts = findConflicts(candidate)
      if (conflicts.length) return { ok: false, conflicts }
    }
    const text = `${klass.name} · ${DAYS[proposal.day]} ${proposal.start}–${proposal.end}${approve ? ` · ${candidate.room}` : ''}`
    const parents = state.students.filter(student => student.classId === proposal.classId && student.status === 'Đang học')
      .flatMap(student => student.parents || (student.parent ? [student.parent] : []))
    update(current => withAudit(withNotes({
      ...current,
      proposals: current.proposals.map(item => item.id === id ? { ...item, status: approve ? 'approved' : 'rejected', room: candidate.room, decidedBy: actor.name } : item),
      sessions: approve ? [...current.sessions, { ...candidate, id: nextId(current.sessions, 'S', 2), makeup: proposal.type }] : current.sessions,
    }, [
      { toUser: proposal.teacherUser, type: 'proposal', title: approve ? 'Đề xuất đã được duyệt' : 'Đề xuất bị từ chối', body: text, tab: 't-proposal' },
      ...(approve ? [...new Set(parents)].map(user => ({ toUser: user, type: 'schedule', title: `Lịch ${proposal.type.toLowerCase()} mới`, body: text, tab: 'p-schedule' })) : []),
    ]), `${approve ? 'Duyệt' : 'Từ chối'} đề xuất ${id}`))
    return { ok: true }
  }

  // ---- CSKH ----
  function addTicket(input) {
    const item = { owner: 'Chưa phân công', status: 'new', hoursAgo: 0, branch: myBranch(), reply: '', phone: '', ...input, id: nextId(state.tickets, 'CS') }
    update(current => withNotes({ ...current, tickets: [item, ...current.tickets] }, [{
      toRole: 'manager', branch: item.branch, type: 'ticket', title: `Yêu cầu mới ${item.id}`, body: `${item.parent}: ${item.type}.`, tab: 'support',
    }]))
    return item
  }
  function setTicket(id, patch) {
    const ticket = state.tickets.find(item => item.id === id)
    if (!allowed('ticket.manage') || !owns(ticket.branch)) return false
    const notes = ticket.parentUser && (patch.reply || patch.status === 'done') ? [{
      toUser: ticket.parentUser, type: 'ticket', title: patch.status === 'done' ? `Yêu cầu ${id} đã hoàn thành` : `Trung tâm phản hồi yêu cầu ${id}`,
      body: patch.reply || ticket.reply || ticket.content, tab: 'p-requests',
    }] : []
    return update(current => withNotes({ ...current, tickets: current.tickets.map(item => item.id === id ? { ...item, ...patch } : item) }, notes))
  }
  function ticketSla(ticket) {
    const left = SLA_HOURS - ticket.hoursAgo
    if (ticket.status === 'done') return { state: 'done', label: 'Đã xử lý' }
    if (left <= 0) return { state: 'late', label: `Quá hạn ${-left} giờ` }
    return { state: left <= 6 ? 'risk' : 'ok', label: `Còn ${left} giờ` }
  }

  // Chatbot 24/7: trả lời từ cơ sở tri thức và tự tạo ticket khi phụ huynh cần người xử lý.
  const INTENTS = [
    { type: 'Xin nghỉ', test: /xin nghỉ|nghỉ học|báo nghỉ|con ốm|học bù/i, faq: 'F-1' },
    { type: 'Đổi lớp', test: /đổi lớp|chuyển lớp|đổi ca|đổi lịch/i, faq: 'F-3' },
    { type: 'Học phí', test: /học phí|biên lai|thanh toán|công nợ|hóa đơn/i, faq: 'F-2' },
    { type: 'Khiếu nại', test: /khiếu nại|không hài lòng|phản ánh|chưa nhận được|chậm/i, faq: 'F-4' },
  ]
  function answerChat(text) {
    const intent = INTENTS.find(item => item.test.test(text))
    if (!intent) {
      const faq = state.faqs.find(item => text.toLowerCase().split(/\s+/).filter(word => word.length > 3).some(word => item.q.toLowerCase().includes(word)))
      return { reply: faq ? faq.a : 'Mình chưa có câu trả lời sẵn cho nội dung này. Bạn có thể hỏi về xin nghỉ, đổi lớp, học phí hoặc gửi phản ánh để mình tạo yêu cầu cho cơ sở.', ticket: null }
    }
    const isParent = actor?.role === 'parent'
    const ticket = addTicket({
      parent: actor ? actor.name : 'Phụ huynh (chatbot)', parentUser: isParent ? actor.username : undefined, phone: actor?.phone || '',
      student: isParent ? state.students.find(student => student.parent === actor.username)?.name || '—' : '—',
      type: intent.type, content: text, channel: 'Chatbot',
    })
    const faq = state.faqs.find(item => item.id === intent.faq)
    return { reply: `${faq.a} Mình đã tạo yêu cầu ${ticket.id} (${intent.type}) và chuyển cho quản lý cơ sở, hạn phản hồi 24 giờ.`, ticket }
  }

  // ---- Tài chính và học phí ----
  // Tổng tiền luôn do hàm này tính, không nhận từ giao diện.
  const invoiceTotal = item => item.sessions * item.unitPrice - item.deduction + item.extra
  const invoiceState = (item, now = Date.now()) => (item.status === 'pending' && item.dueDate < now ? 'overdue' : item.status)
  const transferNote = item => `HMT ${item.studentId.replace(/\D/g, '').slice(-4)} T${item.month.slice(0, 2)}`

  // Học viên của phiếu thu: theo mã học viên; nhập tay không có mã thì khớp tên + cơ sở, chỉ khi không trùng tên.
  function receiptStudent(current, { studentId, studentName, branch }) {
    if (studentId) return current.students.find(item => item.id === studentId) || null
    const same = current.students.filter(item => studentName && item.name === studentName.trim() && item.branch === branch)
    return same.length === 1 ? same[0] : null
  }

  // Phiếu thu cho học viên chưa thu tiền: tạo khoản chờ phụ huynh thanh toán (hóa đơn pending).
  // Chỉ khi phụ huynh chuyển khoản và quản lý/kế toán xác nhận (confirmInvoice) mới ghi "đã thu" vào dòng tiền.
  function addPendingReceipt(student, { category, note, branch, payer, classLabel, date }, value) {
    const at = date ? new Date(`${date}T09:00:00+07:00`).getTime() || Date.now() : Date.now()
    const id = nextId(state.invoices, 'HD')
    const parentUser = student.parent || null
    const record = invoice(id, student.id, student.name, classLabel.trim() || student.grade, branch, payer.trim() || student.parentName, parentUser,
      1, value, 0, 0, 7, { kind: 'receipt', category, note: note.trim(), month: monthKey(at), createdBy: actor.name })
    update(current => withAudit(withNotes({ ...current, invoices: [record, ...current.invoices] }, parentUser ? [{
      toUser: parentUser, type: 'invoice', title: `Phiếu thu mới ${id} cần thanh toán`, tab: 'p-fees',
      body: `${student.name} · ${category} · ${value.toLocaleString('vi-VN')} đ. Hạn ${new Date(record.dueDate).toLocaleDateString('vi-VN')}.`,
    }] : []), `Tạo phiếu thu ${id} chờ thanh toán`))
    return { ...record, amount: value, pending: true }
  }

  function addTransaction(input) {
    const {
      type, category, amount, note, branch,
      payer = '', phone = '', studentId = '', studentName = '', classLabel = '',
      method = PAYMENT_METHODS[0], reference = '', invoiceId = '', date = '',
    } = input
    if (!allowed('finance.write') || !owns(branch)) return null
    const value = Math.round(parseVndNumber(amount))
    if (!(value > 0)) return null
    // Đã chọn hóa đơn sẵn có = thu tiền trực tiếp, ghi "đã thu" ngay; còn lại có học viên thì chờ phụ huynh thanh toán.
    const student = type === 'income' && !invoiceId ? receiptStudent(state, { studentId, studentName, branch }) : null
    if (student && (!student.classId || student.status !== 'Đang học')) {
      denyHandler('Cần xếp lớp đang học trước khi lập hóa đơn.')
      return null
    }
    if (student) return addPendingReceipt(student, { category, note, branch, payer, classLabel, date }, value)
    const id = nextId(state.transactions.filter(item => item.type === type), type === 'income' ? 'PT' : 'PC', 3)
    const at = date ? new Date(`${date}T09:00:00+07:00`).getTime() || Date.now() : Date.now()
    const record = {
      id, type, category, amount: value, branch, note, at, by: actor.name,
      payer: payer.trim() || (type === 'income' ? (studentName ? `PH em ${studentName}` : `Khách nộp tại ${branch}`) : `Chi vận hành ${branch}`),
      phone: phone.trim(),
      studentId,
      studentName: studentName.trim(),
      classLabel: classLabel.trim(),
      method: method || PAYMENT_METHODS[0],
      reference: reference.trim() || `${type === 'income' ? 'PT' : 'PC'}-${id.replace('-', '')}`,
      invoiceId,
    }
    const paidInvoice = type === 'income' && invoiceId ? state.invoices.find(inv => inv.id === invoiceId && inv.status !== 'paid') : null
    update(current => withAudit(withNotes({
      ...current,
      transactions: [record, ...current.transactions],
      invoices: paidInvoice
        ? current.invoices.map(inv => inv.id === invoiceId ? { ...inv, status: 'paid', paidAt: Date.now() } : inv)
        : current.invoices,
    }, paidInvoice?.parentUser ? [{ toUser: paidInvoice.parentUser, type: 'payment', title: 'Đã xác nhận thanh toán', body: `Trung tâm đã nhận ${value.toLocaleString('vi-VN')} đ cho hóa đơn ${invoiceId}. Cảm ơn anh/chị.`, tab: 'p-fees' }] : []), `Tạo ${type === 'income' ? 'phiếu thu' : 'phiếu chi'} ${record.id}`))
    return record
  }
  function removeTransaction(id) {
    if (!allowed('finance.write') || !owns(state.transactions.find(item => item.id === id)?.branch)) return false
    return update(current => withAudit({ ...current, transactions: current.transactions.filter(item => item.id !== id) }, `Xóa phiếu ${id}`))
  }

  function remindInvoices(ids) {
    if (!allowed('finance.write')) return 0
    const targets = state.invoices.filter(item => ids.includes(item.id) && item.status === 'pending' && (actor.role === 'admin' || item.branch === actor.branch))
    update(current => withAudit(withNotes({
      ...current, invoices: current.invoices.map(item => targets.includes(item) ? { ...item, remindedAt: Date.now() } : item),
    }, targets.filter(item => item.parentUser).map(item => ({
      toUser: item.parentUser, type: 'invoice', title: `Nhắc học phí ${item.student}`, body: `Hóa đơn ${item.id} tháng ${item.month} chưa thanh toán.`, tab: 'p-fees',
    }))), `Nhắc phí ${targets.length} hóa đơn`))
    return targets.length
  }

  // Phụ huynh báo đã chuyển khoản: hóa đơn chờ quản lý xác nhận.
  function payInvoice(id) {
    if (!allowed('invoice.pay')) return false
    const item = state.invoices.find(entry => entry.id === id && entry.parentUser === actor.username && entry.status === 'pending')
    if (!item) return false
    const note = { branch: item.branch, type: 'payment', title: 'Phụ huynh báo đã chuyển khoản', body: `${item.parent} · ${item.student} · hóa đơn ${id}.`, tab: 'finance' }
    return update(current => withNotes({
      ...current, invoices: current.invoices.map(entry => entry.id === id ? { ...entry, status: 'awaiting' } : entry),
    }, [{ ...note, toRole: 'manager' }]))
  }

  // Xác nhận đã nhận tiền: ghi phiếu thu nên doanh thu trên Dashboard và Tài chính tăng theo.
  function confirmInvoice(id) {
    if (!allowed('invoice.confirm')) return false
    const item = state.invoices.find(entry => entry.id === id && entry.status !== 'paid')
    if (!item || !owns(item.branch)) return false
    const studentRecord = state.students.find(student => student.id === item.studentId)
    const receiptId = nextId(state.transactions.filter(entry => entry.type === 'income'), 'PT', 3)
    const receipt = {
      id: receiptId,
      type: 'income',
      category: item.category || 'Học phí',
      amount: invoiceTotal(item),
      branch: item.branch,
      note: item.note ? `${item.note} · hóa đơn ${id}` : `${item.student} · hóa đơn ${id}`,
      at: Date.now(),
      by: actor.name,
      payer: item.parent,
      phone: studentRecord?.phone || '',
      studentId: item.studentId,
      studentName: item.student,
      classLabel: item.classLabel,
      method: 'Chuyển khoản / VietQR',
      reference: transferNote(item),
      invoiceId: item.id,
    }
    return update(current => withAudit(withNotes({
      ...current,
      invoices: current.invoices.map(entry => entry.id === id ? { ...entry, status: 'paid', paidAt: Date.now() } : entry),
      transactions: [receipt, ...current.transactions],
    }, item.parentUser ? [{ toUser: item.parentUser, type: 'payment', title: 'Đã xác nhận thanh toán', body: `Trung tâm đã nhận học phí hóa đơn ${id}. Cảm ơn anh/chị.`, tab: 'p-fees' }] : []), `Xác nhận thanh toán ${id}`))
  }

  // ---- Tin nhắn ----
  const classTeacherUsers = (current, classIds) => current.accounts
    .filter(item => item.role === 'teacher' && current.classes.some(klass => classIds.includes(klass.id) && klass.teacher === item.name))
  function contactsFor(who = actor, current = state) {
    if (!who) return []
    const active = current.accounts.filter(item => item.status === 'active' && item.role !== 'student' && item.username !== who.username)
    if (who.role === 'admin') return active
    if (who.role === 'parent') {
      const classIds = current.students.filter(student => student.parent === who.username).map(student => student.classId)
      return [...classTeacherUsers(current, classIds), ...active.filter(item => item.role === 'manager' && item.branch === who.branch)]
    }
    if (who.role === 'teacher' || who.role === 'assistant') {
      const classIds = current.classes.filter(klass => klass.teacher === who.name).map(klass => klass.id)
      const parents = current.students.filter(student => classIds.includes(student.classId) && student.parent).map(student => student.parent)
      return active.filter(item => parents.includes(item.username) || (item.role === 'manager' && item.branch === who.branch))
    }
    return active.filter(item => item.role === 'admin' || item.branch === who.branch)
  }
  const threadsFor = (who = actor, current = state) => current.threads
    .filter(thread => thread.members.includes(who?.username)).sort((a, b) => b.lastAt - a.lastAt)
  const isUnread = (thread, who = actor) => thread.lastAt > (thread.seen[who.username] || 0)

  function openThread(username) {
    const existing = state.threads.find(thread => thread.members.length === 2 && thread.members.includes(actor.username) && thread.members.includes(username))
    if (existing) return existing.id
    if (!contactsFor().some(item => item.username === username)) return null
    const other = state.accounts.find(item => item.username === username)
    const id = nextId(state.threads, 'TH', 2)
    return update(current => ({ ...current, threads: [{ id, title: `${actor.name} · ${other.name}`, members: [actor.username, username], lastAt: Date.now(), seen: { [actor.username]: Date.now() } }, ...current.threads] })) ? id : null
  }

  function sendMessage(threadId, text) {
    const body = text.trim()
    const thread = state.threads.find(item => item.id === threadId && item.members.includes(actor.username))
    if (!body || !thread) return false
    const now = Date.now()
    return update(current => withNotes({
      ...current,
      messages: [...current.messages, { id: nextId(current.messages, 'M', 3), threadId, from: actor.username, text: body, at: now }],
      threads: current.threads.map(item => item.id === threadId ? { ...item, lastAt: now, seen: { ...item.seen, [actor.username]: now } } : item),
    }, thread.members.filter(user => user !== actor.username).map(user => ({ toUser: user, type: 'message', title: `Tin nhắn mới từ ${actor.name}`, body: body.slice(0, 80), tab: 'messages' }))))
  }
  const markThreadSeen = threadId => update(current => ({
    ...current, threads: current.threads.map(item => item.id === threadId ? { ...item, seen: { ...item.seen, [actor.username]: Date.now() } } : item),
  }), { silent: true })

  // ---- Giao việc ----
  function assigneesFor(who = actor, current = state) {
    const staff = current.accounts.filter(item => item.status === 'active' && !['parent','student'].includes(item.role) && item.username !== who?.username)
    if (who?.role === 'admin') return staff.filter(item => item.role === 'manager')
    if (who?.role === 'manager') return staff.filter(item => item.branch === who.branch && !['admin', 'manager'].includes(item.role))
    return []
  }
  function addTask({ title, description, assignee, priority, due }) {
    if (!allowed('task.assign') || !assigneesFor().some(item => item.username === assignee)) return null
    const target = state.accounts.find(item => item.username === assignee)
    const record = { id: nextId(state.tasks, 'CV', 2), title: title.trim(), description, assignee, assigner: actor.username, branch: target.branch, priority, due: Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(due) ? due+'T23:59:59+07:00' : due), status: 'new', comments: [] }
    update(current => withNotes({ ...current, tasks: [record, ...current.tasks] }, [{ toUser: assignee, type: 'task', title: 'Bạn được giao việc mới', body: record.title, tab: 'tasks' }]))
    return record
  }
  function patchTask(id, patch, comment) {
    const task = state.tasks.find(item => item.id === id && [item.assignee, item.assigner].includes(actor.username))
    if (!task) return false
    const other = task.assignee === actor.username ? task.assigner : task.assignee
    const labels = { new: 'Mới', doing: 'Đang làm', done: 'Hoàn thành' }
    return update(current => withNotes({
      ...current,
      tasks: current.tasks.map(item => item.id === id ? {
        ...item, ...patch, comments: comment ? [...item.comments, { from: actor.name, text: comment, at: Date.now() }] : item.comments,
      } : item),
    }, [{ toUser: other, type: 'task', title: comment ? `${actor.name} bình luận công việc` : `Công việc chuyển sang “${labels[patch.status]}”`, body: comment || task.title, tab: 'tasks' }]))
  }

  // ---- Phần bổ sung theo Figma: lịch trực, nhập nhân sự, sửa phiếu, kịch bản tự động, gia hạn ----
  const SHIFTS = ['Sáng 8–12h', 'Chiều 13–17h', 'Tối 17–21h']
  const RENEWAL_STATUSES = ['Chưa liên hệ', 'Đã liên hệ', 'Đã tái đăng ký', 'Không tiếp tục']

  function assignShift(branch, day, shift, staffId) {
    if (!allowed('staff.write') || !owns(branch)) return false
    if (state.shifts.some(item => item.branch === branch && item.day === day && item.shift === shift && item.staffId === staffId)) return false
    return update(current => ({ ...current, shifts: [...current.shifts, { id: nextId(current.shifts, 'LT', 2), branch, day, shift, staffId }] }))
  }
  const removeShift = id => allowed('staff.write') && update(current => ({ ...current, shifts: current.shifts.filter(item => item.id !== id) }))
  // Cảnh báo trùng: một người bị xếp từ 2 ca trở lên trong cùng một ngày.
  const shiftClashes = (shifts = state.shifts) => shifts.filter(item => shifts.some(other => other.id !== item.id && other.staffId === item.staffId && other.day === item.day))

  // Nhập danh sách nhân sự từ CSV (cột: Họ tên, Vị trí, SĐT, Hợp đồng, Lương triệu). Dòng thiếu tên hoặc sai SĐT bị bỏ qua.
  function importStaff(rows, branch) {
    if (!allowed('staff.write') || !owns(branch)) return { added: 0, skipped: rows.length }
    const seen = new Set(state.staff.filter(s=>s.branch===branch).map(s=>digits(s.phone)))
    const valid = rows.filter(row => {
      if (!row || typeof row.name!=="string" || typeof row.phone!=="string") return false
      const phone = digits(row.phone)
      if (!row.name?.trim() || !/^0\d{9}$/.test(phone) || seen.has(phone)) return false
      seen.add(phone)
      return true
    })
    update(current => withAudit({
      ...current,
      staff: [...current.staff, ...valid.map((row, index) => {
        const rawSal = parseVndNumber(row.salary)
        const salMillions = actor.role==='admin' ? normalizeSalary(rawSal) : 0
        return {
          id: `NS-I${revision}-${index}`, name: row.name.trim(), role: row.role?.trim() || 'Hành chính', branch,
          phone: row.phone.trim(), contract: row.contract?.trim() || 'Toàn thời gian', joined: new Date().toLocaleDateString('vi-VN'),
          status: 'Đang làm việc', checkIn: '—', sessions: 0, kpi: 0, salary: salMillions, payroll: salMillions ? 'Chờ duyệt' : 'Chưa thiết lập',
        }
      })],
    }, `Nhập ${valid.length} nhân sự từ CSV`))
    return { added: valid.length, skipped: rows.length - valid.length }
  }

  function updateTransaction(id, input) {
    const { category, amount, note, branch, payer, phone, studentId, studentName, classLabel, method, reference, invoiceId, date } = input
    if (!allowed('finance.write') || !owns(state.transactions.find(item => item.id === id)?.branch) || !owns(branch)) return false
    const value = Math.round(parseVndNumber(amount))
    if (!(value > 0)) return false
    return update(current => withAudit({
      ...current,
      transactions: current.transactions.map(item => {
        if (item.id !== id) return item
        const at = date ? new Date(`${date}T09:00:00+07:00`).getTime() || item.at : item.at
        return {
          ...item,
          category,
          amount: value,
          note,
          branch,
          at,
          payer: payer !== undefined ? payer : item.payer,
          phone: phone !== undefined ? phone : item.phone,
          studentId: studentId !== undefined ? studentId : item.studentId,
          studentName: studentName !== undefined ? studentName : item.studentName,
          classLabel: classLabel !== undefined ? classLabel : item.classLabel,
          method: method !== undefined ? method : item.method,
          reference: reference !== undefined ? reference : item.reference,
          invoiceId: invoiceId !== undefined ? invoiceId : item.invoiceId,
        }
      }),
    }, `Sửa phiếu ${id}`))
  }
  const restoreTransaction = record => allowed('finance.write') && update(current => ({ ...current, transactions: [record, ...current.transactions] }))

  const toggleAutomation = id => allowed('support.write') && update(current => withAudit({
    ...current, automations: current.automations.map(item => item.id === id ? { ...item, enabled: !item.enabled } : item),
  }, `Bật/tắt kịch bản ${id}`))
  function scheduleRenewal(studentId, endDate) {
    if (!allowed('support.write')) return false
    const student = state.students.find(s => s.id === studentId)
    const klass = state.classes.find(k => k.id === student?.classId)
    if (!klass || student.status !== 'Đang học' || !owns(student.branch)) return false
    const id = 'GH-' + student.id + '-' + klass.id
    const existing = state.renewals.find(r=>r.id===id)
    const entry = {
      id, studentId, classId:klass.id, student:student.name, parent:student.parentName, phone:student.phone,
      classLabel:klass.name, branch:student.branch, endDate,
      endsInDays:remainingDays(endDate), status:existing?.endDate===endDate ? existing.status : RENEWAL_STATUSES[0],
    }
    return update(current => withAudit({...current,renewals:[entry,...current.renewals.filter(r=>r.id!==id)]},
      'Hẹn gia hạn ' + student.id + ' đến ' + endDate))
  }
  const setRenewal = (id, status) => allowed('support.write') && update(current => ({
    ...current, renewals: current.renewals.map(item => item.id === id ? { ...item, status } : item),
  }))

  return {
    snapshot: () => state,
    myBranch,
    allowed,
    notesFor,
    findClassForLead,
    findDuplicateLead,
    findConflicts,
    freeRooms,
    scanConflicts,
    lessonSla,
    ticketSla,
    invoiceTotal,
    invoiceState,
    transferNote,
    contactsFor,
    threadsFor,
    isUnread,
    assigneesFor,
    SHIFTS,
    RENEWAL_STATUSES,
    shiftClashes,
    markRead,
    markAllRead,
    setTarget(branch, target, revenue) {
      if (!allowed('account.manage')) return false
      return update(current => withAudit({...current,
        goals:{...current.goals,[branch]:{target,revenue}},
        targets:current.targets.map(t=>t.branch===branch?{...t,target,revenue}:t)
      }, 'Cập nhật chỉ tiêu ' + branch))
    },
    saveSettings,
    addLead,
    moveLead,
    toggleActivity,
    addActivity,
    addStudent,
    setStudentStatus,
    assignStudentClass,
    addClass,
    proposeClass,
    decideClassProposal,
    addStaff,
    updateStaff,
    removeStaff,
    approvePayroll,
    requestPayrollApproval,
    saveSession,
    removeSession,
    startLesson,
    saveLesson,
    addProposal,
    decideProposal,
    addTicket,
    setTicket,
    answerChat,
    addTransaction,
    removeTransaction,
    remindInvoices,
    payInvoice,
    confirmInvoice,
    openThread,
    sendMessage,
    markThreadSeen,
    addTask,
    patchTask,
    assignShift,
    removeShift,
    importStaff,
    updateTransaction,
    restoreTransaction,
    toggleAutomation,
    scheduleRenewal,
    setRenewal
  }
}
