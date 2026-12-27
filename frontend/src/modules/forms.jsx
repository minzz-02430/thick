import { useNow } from './controls'
import { useState } from 'react'
import {
  BRANCHES, GRADE_GROUPS, gradeNumber, groupForGrade, PAYMENT_METHODS, STUDENT_STATUSES,
  addClass, addStaff, addStudent, addTransaction, invoiceTotal, myBranch, proposeClass, transferNote, updateStaff, updateTransaction, useStore,
} from './store'
import { formatMoney, formatMoneyInput, parseMoneyInput } from './format'
import { Field, Modal } from './ui'
import { navigate, toast } from './controls'

const PHONE = /^0\d{9}$/
const todayIso = () => new Date(Date.now()+7*3600000).toISOString().slice(0, 10)
const toIsoDate = time => new Date((time || Date.now())+7*3600000).toISOString().slice(0, 10)

const useFields = initial => {
  const [form, setForm] = useState(initial)
  return [form, key => event => setForm(current => ({ ...current, [key]: event.target.value })), setForm]
}
const Actions = ({ onClose, label }) => (
  <div className="hm-form-actions">
    <button type="button" className="button" onClick={onClose}>Hủy</button>
    <button type="submit" className="button primary">{label}</button>
  </div>
)
const BranchField = ({ role, value, onChange }) => (
  <Field label="Cơ sở">
    {id => (
      <select id={id} value={value} onChange={onChange} disabled={role !== 'admin'}>
        {BRANCHES.map(item => <option key={item}>{item}</option>)}
      </select>
    )}
  </Field>
)

export function StudentForm({ role, onClose, onCreated }) {
  const store = useStore()
  const [form, set, setForm] = useFields({
    name: '',
    classId: store.classes.find(item => item.branch === (role === 'admin' ? BRANCHES[0] : myBranch()))?.id || '',
    parentName: '',
    phone: '',
    birth: '',
    branch: role === 'admin' ? BRANCHES[0] : myBranch(),
    status: STUDENT_STATUSES[0],
  })
  const [error, setError] = useState('')
  const classes = store.classes.filter(item => item.branch === form.branch)
  const changeBranch = event => {
    const nextBranch = event.target.value
    const firstClass = store.classes.find(item => item.branch === nextBranch)
    setForm(current => ({ ...current, branch: nextBranch, classId: firstClass?.id || '' }))
  }
  const submit = event => {
    event.preventDefault()
    if (!PHONE.test(form.phone.replace(/\s/g, ''))) return setError('Số điện thoại cần 10 chữ số, bắt đầu bằng 0.')
    const pickedClass = store.classes.find(item => item.id === form.classId)
    if (form.status === 'Đang học' && pickedClass && pickedClass.size >= pickedClass.capacity) {
      return setError(`Lớp ${pickedClass.name} đã đủ sĩ số (${pickedClass.size}/${pickedClass.capacity}).`)
    }
    const record = addStudent({ ...form, birth: form.birth.split('-').reverse().join('/') })
    if (record) {
      toast(
        `Đã thêm học viên ${record.name} (${record.id})${pickedClass ? ` vào lớp ${pickedClass.name}` : ''}. ${record.status === 'Đang học' && pickedClass ? 'Đã thêm vào sổ điểm danh.' : 'Chưa đưa vào sổ điểm danh.'}`,
        { label: 'Xem hồ sơ', run: () => navigate('education') },
      )
      onCreated?.(record)
    }
    return onClose()
  }
  return (
    <Modal title="Thêm học viên" description="Học viên mới được lưu vào Hồ sơ học viên, cộng sĩ số lớp, thêm vào danh sách Điểm danh & nhận xét và cập nhật Dashboard." onClose={onClose}>
      <form className="hm-form" onSubmit={submit}>
        <Field label="Họ tên học viên">{id => <input id={id} required value={form.name} onChange={set('name')} placeholder="Nguyễn Minh Khang" />}</Field>
        <Field label="Ngày sinh">{id => <input id={id} type="date" required value={form.birth} onChange={set('birth')} />}</Field>
        <BranchField role={role} value={form.branch} onChange={changeBranch} />
        <Field label="Xếp lớp học">
          {id => (
            <select id={id} value={form.classId} onChange={set('classId')}>
              <option value="">Chưa xếp lớp (lưu hồ sơ chờ xếp lớp)</option>
              {classes.map(item => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.branch} ({item.size}/{item.capacity} HS)
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Họ tên phụ huynh">{id => <input id={id} required value={form.parentName} onChange={set('parentName')} placeholder="Anh/Chị..." />}</Field>
        <Field label="SĐT phụ huynh" error={error}>{id => <input id={id} required inputMode="tel" value={form.phone} onChange={set('phone')} placeholder="09xxxxxxxx" />}</Field>
        <Field label="Trạng thái học sinh">
          {id => (
            <select id={id} value={form.status} onChange={set('status')}>
              {STUDENT_STATUSES.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
          )}
        </Field>
        <Actions onClose={onClose} label="Lưu học viên" />
      </form>
    </Modal>
  )
}

export function ClassForm({ role, onClose, onProposed }) {
  const store = useStore()
  const isManager = role === 'manager'
  const [form, set, setForm] = useFields({ name: '', group: GRADE_GROUPS[0], teacher: '', capacity: 18, branch: role === 'admin' ? BRANCHES[0] : myBranch(), note: '' })
  const teachers = store.staff.filter(item => item.role.startsWith('Giáo viên') && item.branch === form.branch)
  const cleanName = form.name.trim().toLowerCase()
  const duplicateClass = store.classes.some(item => item.branch === form.branch && item.name.toLowerCase() === cleanName)
  const duplicateProposal = (store.classProposals || []).some(item => item.status === 'pending' && item.branch === form.branch && item.name.toLowerCase() === cleanName)
  const duplicate = duplicateClass || duplicateProposal
  const submit = event => {
    event.preventDefault()
    if (duplicate) return
    const payload = { ...form, teacher: form.teacher || teachers[0]?.name || 'Chưa phân công' }
    if (isManager) {
      const proposal = proposeClass(payload)
      if (proposal) {
        toast(`Đã gửi đề xuất mở lớp ${proposal.name} (${proposal.id}) tới Ban giám đốc duyệt.`)
        onProposed?.(proposal)
      }
    } else {
      const record = addClass(payload)
      if (record) toast(`Đã tạo lớp ${record.name}. Vào Thời khóa biểu để xếp buổi học.`)
    }
    onClose()
  }
  return (
    <Modal
      title={isManager ? 'Đề xuất tạo lớp học' : 'Tạo lớp học'}
      description={isManager ? 'Đề xuất mở lớp sẽ được gửi tới Ban giám đốc phê duyệt trước khi lớp chính thức hoạt động.' : undefined}
      onClose={onClose}
    >
      <form className="hm-form" onSubmit={submit}>
        <Field label="Tên lớp" error={duplicateClass ? 'Cơ sở này đã có lớp trùng tên.' : duplicateProposal ? 'Đã có đề xuất mở lớp trùng tên đang chờ duyệt.' : ''}>{id => <input id={id} required value={form.name} onChange={event => {
          const name = event.target.value
          setForm(current => ({...current, name, group:groupForGrade(gradeNumber(name)) || current.group}))
        }} placeholder="Toán 6 nâng cao"  />}</Field>
        <Field label="Khối">{id => <select id={id} value={form.group} onChange={set('group')}>{GRADE_GROUPS.map(item => <option key={item}>{item}</option>)}</select>}</Field>
        <BranchField role={role} value={form.branch} onChange={event => setForm({...form,branch:event.target.value,teacher:''})} />
        <Field label="Giáo viên">
          {id => (
            <select id={id} value={form.teacher} onChange={set('teacher')}>
              {teachers.map(item => <option key={item.id}>{item.name}</option>)}
              {!teachers.length && <option value="">Chưa có giáo viên tại cơ sở</option>}
            </select>
          )}
        </Field>
        <Field label="Sĩ số tối đa">{id => <input id={id} type="number" min="1" max="40" required value={form.capacity} onChange={set('capacity')} />}</Field>
        {isManager && (
          <div className="hm-span-2">
            <Field label="Ghi chú / Lý do đề xuất mở lớp">
              {id => <textarea id={id} rows={2} value={form.note} onChange={set('note')} placeholder="VD: Nhu cầu đăng ký khối 6 tăng cao, đã có 12 học viên chờ xếp lớp" />}
            </Field>
          </div>
        )}
        <Actions onClose={onClose} label={isManager ? 'Gửi đề xuất duyệt' : 'Tạo lớp'} />
      </form>
    </Modal>
  )
}

export function StaffForm({ role, staff, onClose }) {
  const today = new Date(useNow()).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})
  const isEdit = Boolean(staff)
  const [form, set, setForm] = useFields(staff
    ? {
      name: staff.name || '',
      role: staff.role || 'Giáo viên Toán',
      phone: staff.phone || '',
      contract: staff.contract || 'Toàn thời gian',
      status: staff.status || 'Đang làm việc',
      salary: formatMoneyInput(Math.round((Number(staff.salary) || 0) * 1e6)),
      joined: staff.joined || today,
      branch: staff.branch || (role === 'admin' ? BRANCHES[0] : myBranch()),
    }
    : {
      name: '',
      role: 'Giáo viên Toán',
      phone: '',
      contract: 'Toàn thời gian',
      status: 'Đang làm việc',
      salary: '',
      joined: today,
      branch: role === 'admin' ? BRANCHES[0] : myBranch(),
    })
  const [error, setError] = useState('')
  const [salaryError, setSalaryError] = useState('')
  const salaryValue = parseMoneyInput(form.salary)
  const onSalaryChange = event => {
    setSalaryError('')
    setForm(current => ({ ...current, salary: formatMoneyInput(event.target.value) }))
  }
  const submit = event => {
    event.preventDefault()
    if (!PHONE.test(form.phone.replace(/\s/g, ''))) return setError('Số điện thoại cần 10 chữ số, bắt đầu bằng 0.')
    if (role === 'admin' && salaryValue < 1000000) return setSalaryError('Lương tháng cần từ 1.000.000 đ trở lên.')
    const values = { ...form, salary: salaryValue }
    if (role !== 'admin') delete values.salary
    if (isEdit) {
      const updated = updateStaff(staff.id, values)
      if (updated) toast(`Đã cập nhật nhân sự ${updated.name} (${updated.id}).`)
    } else {
      const record = addStaff(values)
      if (record) toast(`Đã thêm nhân sự ${record.name} (${record.id}).`)
    }
    return onClose()
  }
  return (
    <Modal
      title={isEdit ? `Chỉnh sửa nhân sự · ${staff.id}` : 'Thêm nhân sự'}
      description={role !== 'admin' ? 'Ban giám đốc quản lý mức lương riêng.' : isEdit ? 'Cập nhật thông tin hồ sơ, vị trí, hợp đồng, trạng thái và mức lương của nhân sự.' : 'Tài khoản đăng nhập do Ban giám đốc cấp riêng ở Cài đặt.'}
      onClose={onClose}
    >
      <form className="hm-form" onSubmit={submit}>
        <Field label="Họ tên">{id => <input id={id} required value={form.name} onChange={set('name')} placeholder="Nguyễn Văn A" />}</Field>
        <Field label="Vị trí">{id => <select id={id} value={form.role} onChange={set('role')}>{['Giáo viên Toán', 'Trợ giảng', 'Tư vấn viên', 'Kế toán', 'Hành chính'].map(item => <option key={item}>{item}</option>)}</select>}</Field>
        <BranchField role={role} value={form.branch} onChange={set('branch')} />
        <Field label="Loại hợp đồng">{id => <select id={id} value={form.contract} onChange={set('contract')}>{['Toàn thời gian', 'Bán thời gian', 'Thử việc'].map(item => <option key={item}>{item}</option>)}</select>}</Field>
        <Field label="Số điện thoại" error={error}>{id => <input id={id} required inputMode="tel" value={form.phone} onChange={set('phone')} placeholder="09xxxxxxxx" />}</Field>
        {isEdit && (
          <Field label="Trạng thái">
            {id => (
              <select id={id} value={form.status} onChange={set('status')}>
                {['Đang làm việc', 'Nghỉ phép', 'Tạm nghỉ'].map(item => <option key={item}>{item}</option>)}
              </select>
            )}
          </Field>
        )}
        {role === 'admin' && <Field
          label="Lương tháng (đồng)"
          error={salaryError}
          hint={salaryValue > 0 ? `Định dạng: ${salaryValue.toLocaleString('vi-VN')} đ (= ${(salaryValue / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} triệu đồng/tháng)` : 'Nhập số tiền, hệ thống tự động phân cách hàng nghìn'}
        >
          {id => (
            <input
              id={id}
              type="text"
              inputMode="numeric"
              required
              value={form.salary}
              onChange={onSalaryChange}
              placeholder="12.000.000"
            />
          )}
        </Field>}
        <Actions onClose={onClose} label={isEdit ? 'Lưu thay đổi' : 'Lưu nhân sự'} />
      </form>
    </Modal>
  )
}

const CATEGORIES = {
  income: ['Học phí', 'Giáo trình, tài liệu', 'Lệ phí thi thử / kiểm tra', 'Thu khác'],
  expense: ['Lương & vận hành', 'Marketing', 'Cơ sở vật chất', 'Học bổng / hoàn phí', 'Chi khác'],
}

export function TransactionForm({ role, type, record, onClose }) {
  const store = useStore()
  const defaultBranch = role === 'admin' ? BRANCHES[0] : myBranch()
  const [form, set, setForm] = useFields(record
    ? {
      category: record.category,
      amount: formatMoneyInput(record.amount),
      note: record.note,
      branch: record.branch,
      payer: record.payer || '',
      phone: record.phone || '',
      studentId: record.studentId || '',
      studentName: record.studentName || '',
      classLabel: record.classLabel || '',
      method: record.method || PAYMENT_METHODS[0],
      reference: record.reference || '',
      invoiceId: record.invoiceId || '',
      date: toIsoDate(record.at),
    }
    : {
      category: CATEGORIES[type][0],
      amount: '',
      note: '',
      branch: defaultBranch,
      payer: '',
      phone: '',
      studentId: '',
      studentName: '',
      classLabel: '',
      method: PAYMENT_METHODS[0],
      reference: '',
      invoiceId: '',
      date: todayIso(),
    })
  const [amountError, setAmountError] = useState('')
  const label = type === 'income' ? 'phiếu thu' : 'phiếu chi'
  const amountValue = parseMoneyInput(form.amount)

  const unpaidInvoices = store.invoices.filter(item => item.status !== 'paid' && (role === 'admin' || item.branch === myBranch()))
  const branchStudents = store.students.filter(item => item.classId && item.status === 'Đang học' && (role === 'admin' || item.branch === myBranch()))
  const classNameOf = classId => store.classes.find(item => item.id === classId)?.name || ''

  const handleQuickPick = event => {
    const val = event.target.value
    if (!val) return
    if (val.startsWith('INV:')) {
      const invId = val.slice(4)
      const inv = store.invoices.find(item => item.id === invId)
      if (!inv) return
      const stu = store.students.find(item => item.id === inv.studentId)
      const total = invoiceTotal(inv)
      setForm(current => ({
        ...current,
        category: 'Học phí',
        payer: inv.parent,
        phone: stu?.phone || current.phone,
        studentId: inv.studentId,
        studentName: inv.student,
        classLabel: inv.classLabel,
        branch: inv.branch,
        amount: formatMoneyInput(total),
        invoiceId: inv.id,
        reference: transferNote(inv),
        note: `Thu học phí tháng ${inv.month} · ${inv.student} (${inv.classLabel}) · HĐ ${inv.id}`,
      }))
    } else if (val.startsWith('STU:')) {
      const stuId = val.slice(4)
      const stu = store.students.find(item => item.id === stuId)
      if (!stu) return
      const clsName = classNameOf(stu.classId) || stu.grade
      setForm(current => ({
        ...current,
        payer: stu.parentName,
        phone: stu.phone,
        studentId: stu.id,
        studentName: stu.name,
        classLabel: clsName,
        branch: stu.branch,
        invoiceId: '',
        note: current.note || `Thu ${current.category.toLowerCase()} · ${stu.name} (${clsName})`,
      }))
    }
  }

  const onAmountChange = event => {
    setAmountError('')
    setForm(current => ({ ...current, amount: formatMoneyInput(event.target.value) }))
  }

  const submit = event => {
    event.preventDefault()
    if (!record && type==='income' && form.category==='Học phí' && !form.studentId && !form.invoiceId) return setAmountError('Chọn học viên đã xếp lớp hoặc hóa đơn cần thu.')
    if (amountValue < 1000) return setAmountError('Số tiền cần từ 1.000 đ trở lên.')
    const payload = { ...form, amount: amountValue, type }
    if (record) {
      if (updateTransaction(record.id, payload)) toast(`Đã sửa ${label} ${record.id} (${formatMoney(amountValue)}). Dòng tiền đã cập nhật.`)
    } else {
      const made = addTransaction(payload)
      if (made?.pending) toast(`Đã tạo ${label} ${made.id} (${formatMoney(amountValue)}) cho ${made.student}: chờ phụ huynh thanh toán, xem ở tab Công nợ học phí. Phụ huynh đã nhận thông báo.`)
      else if (made) toast(`Đã tạo ${label} ${made.id} (${formatMoney(amountValue)}). Dòng tiền và Dashboard đã cập nhật.`)
    }
    return onClose()
  }

  return (
    <Modal
      wide
      title={record ? `Sửa ${label} ${record.id}` : `Tạo ${label} mới`}
      description={type === 'income'
        ? 'Điền đầy đủ thông tin người nộp, học viên, lớp, phương thức thanh toán và số tiền có định dạng.'
        : 'Ghi nhận đầy đủ đơn vị nhận, hạng mục chi, chứng từ thanh toán và số tiền có định dạng.'}
      onClose={onClose}
    >
      <form className="hm-form" onSubmit={submit}>
        {type === 'income' && !record && (
          <div className="hm-span-2">
            <Field label="Chọn nhanh từ Hóa đơn công nợ hoặc Hồ sơ học viên (tự động điền thông tin)">
              {id => (
                <select id={id} defaultValue="" onChange={handleQuickPick}>
                  <option value="">-- Nhập thủ công hoặc chọn học viên / hóa đơn cần thu --</option>
                  {unpaidInvoices.length > 0 && (
                    <optgroup label="Hóa đơn học phí đang chờ thu">
                      {unpaidInvoices.map(inv => (
                        <option key={inv.id} value={`INV:${inv.id}`}>
                          [{inv.id}] {inv.student} · {inv.classLabel} · PH {inv.parent} · {formatMoney(invoiceTotal(inv))}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Học viên đã xếp lớp · cần xếp lớp trước khi thu">
                    {branchStudents.map(stu => (
                      <option key={stu.id} value={`STU:${stu.id}`}>
                        [{stu.id}] {stu.name} · {classNameOf(stu.classId) || stu.grade} · PH {stu.parentName} ({stu.phone})
                      </option>
                    ))}
                  </optgroup>
                </select>
              )}
            </Field>
          </div>
        )}

        <Field label="Hạng mục">{id => <select id={id} value={form.category} onChange={set('category')}>{CATEGORIES[type].map(item => <option key={item}>{item}</option>)}</select>}</Field>
        <Field
          label="Số tiền (đồng)"
          error={amountError}
          hint={amountValue > 0 ? `Định dạng: ${amountValue.toLocaleString('vi-VN')} đ (= ${(amountValue / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} triệu đồng)` : 'Tự động tách dấu chấm hàng nghìn khi gõ'}
        >
          {id => (
            <input
              id={id}
              type="text"
              inputMode="numeric"
              required
              value={form.amount}
              onChange={onAmountChange}
              placeholder="2.400.000"
            />
          )}
        </Field>

        <Field label={type === 'income' ? 'Người nộp tiền (Phụ huynh / Khách)' : 'Người / Đơn vị nhận tiền'}>
          {id => <input id={id} required value={form.payer} onChange={set('payer')} placeholder={type === 'income' ? 'VD: Chị Lê Thị Mai' : 'VD: Điện lực / Nhân sự / Đối tác'} />}
        </Field>
        <Field label="Số điện thoại liên hệ">
          {id => <input id={id} inputMode="tel" value={form.phone} onChange={set('phone')} placeholder="09xxxxxxxx" />}
        </Field>

        {type === 'income' && (
          <>
            <Field label="Học viên thụ hưởng">
              {id => <input id={id} value={form.studentName} onChange={set('studentName')} placeholder="VD: Lê Minh Anh (nếu thu học phí/tài liệu)" />}
            </Field>
            <Field label="Lớp / Khóa học">
              {id => <input id={id} value={form.classLabel} onChange={set('classLabel')} placeholder="VD: Toán nâng cao 5A" />}
            </Field>
          </>
        )}

        <Field label="Phương thức thanh toán">
          {id => (
            <select id={id} value={form.method} onChange={set('method')}>
              {PAYMENT_METHODS.map(item => <option key={item}>{item}</option>)}
            </select>
          )}
        </Field>
        <Field label="Số chứng từ / Mã tham chiếu NH">
          {id => <input id={id} value={form.reference} onChange={set('reference')} placeholder="VD: VCB-20261114 hoặc BL-0015" />}
        </Field>

        <Field label="Ngày chứng từ">
          {id => <input id={id} type="date" required value={form.date} onChange={set('date')} />}
        </Field>
        <BranchField role={role} value={form.branch} onChange={set('branch')} />

        <div className="hm-span-2">
          <Field label="Diễn giải / Nội dung chi tiết">
            {id => <input id={id} required value={form.note} onChange={set('note')} placeholder={type === 'income' ? 'VD: Thu học phí tháng 11/2026 của học viên...' : 'VD: Chi thanh toán tiền mặt bằng, điện nước tháng...'} />}
          </Field>
        </div>

        <div className="hm-span-2">
          <Actions onClose={onClose} label={`Lưu ${label}`} />
        </div>
      </form>
    </Modal>
  )
}
