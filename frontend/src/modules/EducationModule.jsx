import { useState } from 'react'
import {
  BRANCHES, DAYS, myBranch, ROOMS, STUDENT_STATUSES,
  assignStudentClass, decideClassProposal, decideProposal, findConflicts, freeRooms, invoiceTotal, lessonSla, removeSession, saveLesson, startLesson, saveSession, scanConflicts, setStudentStatus, useStore,
} from './store'
import { exportCsv, formatDate, formatMoney } from './format'
import { ClassForm, StudentForm } from './forms'
import { Avatar, Badge, BranchFilter, Empty, Field, Kpi, Modal, PageHead, Pager, Progress, Select, Tabs } from './ui'
import { percent, toast, usePager } from './controls'

const slaTone = { done: 'green', ok: 'blue', risk: 'amber', late: 'red' }
const STUDENT_STATUS_TONE = { 'Đang học': 'green', 'Bảo lưu': 'amber', 'Dừng học': 'red' }
const slaIcon = { done: 'fa-circle-check', ok: 'fa-clock', risk: 'fa-hourglass-half', late: 'fa-triangle-exclamation' }
const conflictText = (conflict, className) => conflict.kind === 'room'
  ? `Phòng ${conflict.with.room} đã có lớp ${className(conflict.with.classId)} lúc ${conflict.with.start}–${conflict.with.end}`
  : `GV ${conflict.with.teacher} đang dạy lớp ${className(conflict.with.classId)} lúc ${conflict.with.start}–${conflict.with.end}`

function ClassTable({ classes, onViewRoster }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>LỚP</th><th>KHỐI</th><th>GIÁO VIÊN</th><th>CƠ SỞ</th><th>ĐANG HỌC / TỐI ĐA</th><th>TỶ LỆ LẤP ĐẦY</th><th>TRẠNG THÁI</th><th>HỒ SƠ HS</th></tr>
        </thead>
        <tbody>
          {classes.map(item => {
            const rate = percent(item.size, item.capacity)
            return (
              <tr key={item.id}>
                <td><strong>{item.name}</strong><br /><small>{item.id}</small></td>
                <td>{item.group}</td>
                <td>{item.teacher}</td>
                <td>{item.branch}</td>
                <td><strong>{item.size}/{item.capacity}</strong></td>
                <td>
                  <div className="hm-cell-progress">
                    <Progress value={rate} tone={rate >= 100 ? 'red' : 'orange'} label={`Lấp đầy ${item.name}`} />
                    <span>{rate}%</span>
                  </div>
                </td>
                <td><Badge tone={rate >= 100 ? 'red' : 'green'}>{rate >= 100 ? 'Đủ sĩ số' : 'Đang tuyển'}</Badge></td>
                <td>
                  <button type="button" className="button small" onClick={() => onViewRoster(item.id)}>
                    <i className="fa-solid fa-users" aria-hidden="true"></i>Xem {item.size} HS
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function TransferClassModal({ student, classes, onClose, notify }) {
  const currentClass = classes.find(item => item.id === student.classId)
  const options = classes.filter(item => item.id !== student.classId)
  const firstAvailable = options.find(item => item.size < item.capacity)?.id || ''
  const [targetId, setTargetId] = useState(firstAvailable)
  const [reason, setReason] = useState('')
  const target = classes.find(item => item.id === targetId)
  const isFull = Boolean(target && target.size >= target.capacity)

  const submit = event => {
    event.preventDefault()
    if (!targetId || isFull) return
    if (assignStudentClass(student.id, targetId, reason)) {
      notify(`Đã chuyển học viên ${student.name} (${student.id}) sang lớp ${target.name}. Sĩ số và danh sách điểm danh đã đồng bộ.`)
      onClose()
    }
  }

  return (
    <Modal
      title={`Chuyển lớp · ${student.name}`}
      description={`Mã HV: ${student.id} · Lớp hiện tại: ${currentClass ? `${currentClass.name} (${currentClass.branch})` : 'Chưa xếp lớp'}`}
      onClose={onClose}
    >
      <form className="hm-form" onSubmit={submit}>
        <div className="hm-span-2">
          <Field label="Chọn lớp chuyển đến" error={isFull ? 'Lớp này đã đủ sĩ số, vui lòng chọn lớp khác.' : ''}>
            {id => (
              <select id={id} required value={targetId} onChange={event => setTargetId(event.target.value)}>
                <option value="">-- Chọn lớp chuyển đến --</option>
                {options.map(item => (
                  <option key={item.id} value={item.id} disabled={item.size >= item.capacity}>
                    {item.name} · {item.branch} · GV {item.teacher} ({item.size}/{item.capacity} HS{item.size >= item.capacity ? ' · Đầy' : ''})
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <div className="hm-span-2">
          <Field label="Lý do chuyển lớp (tùy chọn)">
            {id => <input id={id} value={reason} onChange={event => setReason(event.target.value)} placeholder="VD: Đổi ca học phù hợp lịch trường, nâng trình độ…" />}
          </Field>
        </div>
        <div className="hm-form-actions">
          <button type="button" className="button" onClick={onClose}>Hủy</button>
          <button type="submit" className="button primary" disabled={!targetId || isFull}>
            <i className="fa-solid fa-right-left" aria-hidden="true"></i>Xác nhận chuyển lớp
          </button>
        </div>
      </form>
    </Modal>
  )
}

function StudentDetailModal({ student, store, onClose, onTransfer }) {
  const klass = store.classes.find(item => item.id === student.classId)
  const sessions = store.sessions.filter(item => student.status === 'Đang học' && item.classId === student.classId).sort((a,b)=>a.day-b.day || a.start.localeCompare(b.start))
  const lessonHistory = store.lessons
    .map(lesson => ({ lesson, entry: lesson.students.find(item => item.studentId === student.id) }))
    .filter(item => item.entry)
  const invoices = store.invoices.filter(item => item.studentId === student.id)

  return (
    <Modal
      wide
      title={`Hồ sơ học viên · ${student.name}`}
      description={`Mã học viên: ${student.id} · ${student.grade || 'Chưa phân khối'} · Cơ sở ${student.branch}`}
      onClose={onClose}
    >
      <div className="grid-2 hm-flush">
        <div>
          <h3 className="hm-subtitle">Thông tin cá nhân & Phụ huynh</h3>
          <dl className="hm-facts">
            <div><dt>Mã học viên</dt><dd><strong>{student.id}</strong></dd></div>
            <div><dt>Họ và tên</dt><dd>{student.name}</dd></div>
            <div><dt>Ngày sinh</dt><dd>{student.birth || 'Chưa cập nhật'}</dd></div>
            <div><dt>Khối lớp</dt><dd>{student.grade || klass?.group || '—'}</dd></div>
            <div><dt>Trạng thái học tập</dt><dd><Badge tone={STUDENT_STATUS_TONE[student.status || 'Đang học'] || 'green'}>{student.status || 'Đang học'}</Badge></dd></div>
            <div>
              <dt>Lớp đang theo học</dt>
              <dd>
                <strong>{klass ? `${klass.name} (${klass.id})` : 'Chưa xếp lớp'}</strong>
                {onTransfer && (
                  <>
                    {' '}
                    <button type="button" className="button small" onClick={() => onTransfer(student)}>
                      <i className="fa-solid fa-right-left" aria-hidden="true"></i>Chuyển lớp
                    </button>
                  </>
                )}
              </dd>
            </div>
            <div><dt>Giáo viên phụ trách</dt><dd>{klass?.teacher || '—'}</dd></div>
            <div><dt>Cơ sở</dt><dd>{student.branch}</dd></div>
            <div><dt>Phụ huynh</dt><dd>{student.parentName}</dd></div>
            <div><dt>Số điện thoại</dt><dd>{student.phone}</dd></div>
            <div><dt>Tài khoản phụ huynh</dt><dd>{student.parent ? <Badge tone="green" icon="fa-link">Đã liên kết ({student.parent})</Badge> : <Badge tone="slate">Chưa liên kết</Badge>}</dd></div>
          </dl>
        </div>
        <div>
          <h3 className="hm-subtitle">Lịch học cố định ({sessions.length} buổi/tuần)</h3>
          {!sessions.length ? <Empty icon="fa-calendar-xmark">Chưa có lịch học được xếp.</Empty> : (
            <ul className="hm-mini-list">
              {sessions.map(item => (
                <li key={item.id}>
                  <strong>{DAYS[item.day]}</strong>
                  <span>{item.start}–{item.end}<small>Phòng {item.room} · GV {item.teacher}</small></span>
                </li>
              ))}
            </ul>
          )}
          <h3 className="hm-subtitle" style={{ marginTop: 14 }}>Học phí & Hóa đơn ({invoices.length})</h3>
          {!invoices.length ? <p className="hm-form-note">Chưa phát sinh hóa đơn học phí.</p> : (
            <ul className="hm-mini-list">
              {invoices.map(inv => (
                <li key={inv.id}>
                  <strong>{inv.id}</strong>
                  <span>Kỳ {inv.month} · {formatMoney(invoiceTotal(inv))}<small>Hạn: {formatDate(inv.dueDate)}</small></span>
                  <Badge tone={inv.status === 'paid' ? 'green' : inv.status === 'awaiting' ? 'amber' : 'red'}>
                    {inv.status === 'paid' ? 'Đã đóng' : inv.status === 'awaiting' ? 'Chờ xác nhận' : 'Chưa đóng'}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {(student.transfers || []).length > 0 && (
        <>
          <h3 className="hm-subtitle" style={{ marginTop: 16 }}>Lịch sử chuyển lớp ({student.transfers.length})</h3>
          <ul className="hm-mini-list">
            {student.transfers.map((item, idx) => (
              <li key={idx}>
                <strong>{item.fromClassName} → {item.toClassName}</strong>
                <span>{formatDate(item.at)} · {item.by}{item.reason ? ` · ${item.reason}` : ''}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className="hm-subtitle" style={{ marginTop: 16 }}>Sổ điểm danh & nhận xét các buổi học ({lessonHistory.length} buổi)</h3>
      {student.previousGrades?.length>0 && <details>
        <summary>Điểm cũ chưa gắn buổi học</summary>
        {student.previousGrades.map(g=><p key={g.id}>{formatDate(g.at)} · {g.score} điểm · {g.feedback}</p>)}
      </details>}
      {!lessonHistory.length ? <Empty icon="fa-clipboard-check">Chưa có dữ liệu buổi học.</Empty> : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>MÃ BUỔI</th><th>CHUYÊN ĐỀ</th><th>GIÁO VIÊN</th><th>ĐIỂM DANH</th><th>ĐIỂM BTVN</th><th>NHẬN XÉT</th><th>TRẠNG THÁI</th></tr>
            </thead>
            <tbody>
              {lessonHistory.map(({ lesson, entry }) => (
                <tr key={lesson.id}>
                  <td><strong>{lesson.id}</strong></td>
                  <td>{lesson.topic}</td>
                  <td>{lesson.teacher}</td>
                  <td>
                    <Badge tone={entry.status === 'absent' ? 'red' : entry.status === 'late' ? 'amber' : 'green'}>
                      {entry.status === 'absent' ? 'Vắng' : entry.status === 'late' ? 'Đi muộn' : 'Có mặt'}
                    </Badge>
                  </td>
                  <td><strong>{entry.score || '—'}</strong></td>
                  <td>{entry.comment || 'Chưa có nhận xét'}</td>
                  <td><Badge tone={lesson.done ? 'green' : 'blue'}>{lesson.legacy ? 'Lịch sử' : lesson.done ? 'Đã ghi nhận' : 'Bản nháp'}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}

function StudentDirectory({ students, allClasses, transferableClasses, store, notify, classFilter, setClassFilter }) {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState(classFilter !== 'all' && classFilter !== 'unassigned' ? 'Đang học' : 'all')
  const [viewingId, setViewingId] = useState(null)
  const [transferringId, setTransferringId] = useState(null)
  const [size, setSize] = useState(10)
  const text = query.trim().toLowerCase()
  const classOf = id => store.classes.find(item => item.id === id)
  const viewing = viewingId ? store.students.find(item => item.id === viewingId) : null
  const transferring = transferringId ? store.students.find(item => item.id === transferringId) : null

  const filtered = students.filter(item => {
    const matchClass = classFilter === 'all'
      || (classFilter === 'unassigned' ? !item.classId : item.classId === classFilter)
    if (!matchClass) return false
    const st = item.status || 'Đang học'
    if (statusFilter !== 'all' && st !== statusFilter) return false
    if (!text) return true
    const clsName = classOf(item.classId)?.name || ''
    return `${item.id} ${item.name} ${item.parentName} ${item.phone} ${item.grade} ${st} ${clsName} ${item.branch}`.toLowerCase().includes(text)
  })

  const pager = usePager(filtered, size)

  const handleAssignClass = (student, nextClassId) => {
    if (assignStudentClass(student.id, nextClassId)) {
      const target = classOf(nextClassId)
      notify(target
        ? `Đã xếp học viên ${student.name} (${student.id}) vào lớp ${target.name}. Sĩ số lớp và danh sách điểm danh đã tự động đồng bộ.`
        : `Đã chuyển ${student.name} sang trạng thái Chưa xếp lớp.`)
    }
  }

  const exportStudents = () => {
    const count = exportCsv('ho-so-hoc-vien', [
      ['Mã HV', row => row.id],
      ['Họ tên học viên', row => row.name],
      ['Ngày sinh', row => row.birth],
      ['Khối', row => row.grade],
      ['Trạng thái', row => row.status || 'Đang học'],
      ['Lớp đang học', row => classOf(row.classId)?.name || 'Chưa xếp lớp'],
      ['Giáo viên', row => classOf(row.classId)?.teacher || '—'],
      ['Cơ sở', row => row.branch],
      ['Phụ huynh', row => row.parentName],
      ['SĐT phụ huynh', row => row.phone],
    ], filtered)
    toast(`Đã xuất ${count} hồ sơ học viên ra file CSV.`)
  }

  return (
    <>
      <div className="hm-toolbar">
        <div className="hm-filters">
          <label className="hm-search">
            <span className="hm-sr">Tìm hồ sơ học viên</span>
            <i className="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
            <input
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Tìm tên HS, mã HV, phụ huynh, SĐT…"
            />
          </label>
          <Select
            label="Lọc theo lớp"
            icon="fa-chalkboard"
            value={classFilter}
            onChange={setClassFilter}
            options={[
              ['all', `Tất cả lớp (${students.length} HS)`],
              ['unassigned', `Chưa xếp lớp (${students.filter(s => !s.classId).length})`],
              ...allClasses.map(item => [item.id, `${item.name} · ${item.size}/${item.capacity} HS`]),
            ]}
          />
          <Select
            label="Trạng thái học sinh"
            icon="fa-user-check"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              ['all', 'Tất cả trạng thái'],
              ...STUDENT_STATUSES.map(st => [st, `${st} (${students.filter(s => (s.status || 'Đang học') === st).length})`]),
            ]}
          />
          <button type="button" className="button small" onClick={exportStudents}>
            <i className="fa-solid fa-download" aria-hidden="true"></i>Xuất CSV
          </button>
        </div>
      </div>

      {!filtered.length ? <Empty icon="fa-user-graduate">Không tìm thấy hồ sơ học viên nào khớp bộ lọc.</Empty> : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>MÃ HV</th>
                  <th>HỌC VIÊN</th>
                  <th>NGÀY SINH · KHỐI</th>
                  <th>TRẠNG THÁI</th>
                  <th>LỚP ĐANG HỌC</th>
                  <th>GIÁO VIÊN</th>
                  <th>CƠ SỞ</th>
                  <th>PHỤ HUYNH & SĐT</th>
                  <th>THAO TÁC</th>
                </tr>
              </thead>
              <tbody>
                {pager.rows.map(student => {
                  const klass = classOf(student.classId)
                  return (
                    <tr key={student.id}>
                      <td>
                        <strong>{student.id}</strong>
                        {student.isNew && <><br /><Badge tone="green">Mới</Badge></>}
                      </td>
                      <td>
                        <span className="hm-person">
                          <Avatar name={student.name} />
                          <span>
                            <strong>{student.name}</strong>
                            <small>{student.leadId ? `Ghi danh từ CRM (${student.leadId})` : 'Học viên chính thức'}</small>
                          </span>
                        </span>
                      </td>
                      <td>{student.birth || '—'}<br /><small>{student.grade || klass?.group || '—'}</small></td>
                      <td>
                        <label className={`hm-inline-select hm-${STUDENT_STATUS_TONE[student.status || 'Đang học'] || 'green'}`}>
                          <span className="hm-sr">Trạng thái của {student.name}</span>
                          <select
                            value={student.status || 'Đang học'}
                            onChange={event => {
                              const nextStatus = event.target.value
                              if (setStudentStatus(student.id, nextStatus)) {
                                notify(`Đã cập nhật trạng thái học viên ${student.name} (${student.id}) sang ${nextStatus}.`)
                              }
                            }}
                          >
                            {STUDENT_STATUSES.map(st => <option key={st} value={st}>{st}</option>)}
                          </select>
                        </label>
                      </td>
                      <td>
                        <label className={`hm-inline-select ${klass ? 'hm-green' : 'hm-amber'}`}>
                          <span className="hm-sr">Lớp của {student.name}</span>
                          <select value={student.classId || ''} onChange={event => handleAssignClass(student, event.target.value)}>
                            <option value="">Chưa xếp lớp</option>
                            {allClasses.map(item => (
                              <option key={item.id} value={item.id}>
                                {item.name} ({item.size}/{item.capacity})
                              </option>
                            ))}
                          </select>
                        </label>
                      </td>
                      <td>{klass?.teacher || '—'}</td>
                      <td>{student.branch}</td>
                      <td>
                        <strong>{student.parentName}</strong><br />
                        <small>{student.phone}</small>
                        {student.parent && <>{' '}<Badge tone="blue" icon="fa-link">TK Phụ huynh</Badge></>}
                      </td>
                      <td>
                        <div className="hm-head-actions">
                          <button type="button" className="button small" onClick={() => setTransferringId(student.id)}>
                            <i className="fa-solid fa-right-left" aria-hidden="true"></i>Chuyển lớp
                          </button>
                          <button type="button" className="button small" onClick={() => setViewingId(student.id)}>
                            <i className="fa-solid fa-id-card" aria-hidden="true"></i>Chi tiết
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="hm-pager-row">
            <label className="hm-inline-select">
              <span>Số dòng mỗi trang</span>
              <select value={size} onChange={event => setSize(Number(event.target.value))}>{[10, 20, 50].map(item => <option key={item} value={item}>{item}</option>)}</select>
            </label>
            <Pager pager={pager} />
          </div>
        </>
      )}

      {viewing && (
        <StudentDetailModal
          student={viewing}
          store={store}
          onClose={() => setViewingId(null)}
          onTransfer={stu => {
            setViewingId(null)
            setTransferringId(stu.id)
          }}
        />
      )}
      {transferring && (
        <TransferClassModal
          student={transferring}
          classes={transferableClasses}
          notify={notify}
          onClose={() => setTransferringId(null)}
        />
      )}
    </>
  )
}

function SessionForm({ initial, classes, sessions, onClose, notify }) {
  const [form, setForm] = useState(initial)
  const className = id => classes.find(item => item.id === id)?.name || id
  const set = key => event => {
    const value = key === 'day' ? Number(event.target.value) : event.target.value
    setForm(current => {
      const next = { ...current, [key]: value }
      // Chọn lớp thì giáo viên và cơ sở đi theo lớp đó.
      if (key === 'classId') {
        const picked = classes.find(item => item.id === value)
        next.teacher = picked.teacher
        next.branch = picked.branch
      }
      return next
    })
  }
  const validTime = form.start < form.end
  const conflicts = validTime ? findConflicts(form, sessions) : []
  const suggestions = conflicts.some(item => item.kind === 'room') ? freeRooms(form, sessions) : []


  const submit = event => {
    event.preventDefault()
    if (!validTime || conflicts.length) return
    saveSession({id:form.id,classId:form.classId,branch:form.branch,day:form.day,start:form.start,end:form.end,room:form.room,teacher:form.teacher})
    notify(`Đã lưu buổi ${className(form.classId)} · ${DAYS[form.day]} ${form.start}–${form.end} · ${form.room}. Không phát hiện xung đột.`)
    onClose()
  }

  return (
    <Modal title={initial.id ? 'Sửa buổi học' : 'Xếp buổi học mới'} description="Lịch được quét xung đột phòng và giáo viên ngay khi bạn chọn." onClose={onClose}>
      <form className="hm-form" onSubmit={submit}>
        <Field label="Lớp học">{id => <select id={id} value={form.classId} onChange={set('classId')}>{classes.map(item => <option key={item.id} value={item.id}>{item.name} · {item.branch}</option>)}</select>}</Field>
        <Field label="Thứ">{id => <select id={id} value={form.day} onChange={set('day')}>{DAYS.map((day, index) => <option key={day} value={index}>{day}</option>)}</select>}</Field>
        <Field label="Bắt đầu">{id => <input id={id} type="time" required value={form.start} onChange={set('start')} />}</Field>
        <Field label="Kết thúc" error={!validTime && 'Giờ kết thúc phải sau giờ bắt đầu.'}>{id => <input id={id} type="time" required value={form.end} onChange={set('end')} />}</Field>
        <Field label="Phòng học">{id => <select id={id} value={form.room} onChange={set('room')}>{ROOMS.map(room => <option key={room}>{room}</option>)}</select>}</Field>
        <Field label="Giáo viên">{id => <input id={id} readOnly value={form.teacher} />}</Field>

        <div className={`hm-scan ${conflicts.length ? 'bad' : 'good'}`} role="status">
          <i className={`fa-solid ${conflicts.length ? 'fa-triangle-exclamation' : 'fa-shield-halved'}`} aria-hidden="true"></i>
          <div>
            <strong>{conflicts.length ? `Phát hiện ${conflicts.length} xung đột` : 'Không có xung đột lịch hoặc phòng'}</strong>
            {conflicts.map((conflict, index) => <p key={index}>{conflictText(conflict, className)}</p>)}
            {suggestions.length > 0 && (
              <p className="hm-suggest">
                Phòng trống cùng khung giờ:
                {suggestions.map(room => (
                  <button key={room} type="button" onClick={() => setForm(current => ({ ...current, room }))}>{room}</button>
                ))}
              </p>
            )}
          </div>
        </div>

        <div className="hm-form-actions">
          {initial.id && <button type="button" className="button hm-danger" onClick={() => { removeSession(initial.id); notify('Đã xóa buổi học khỏi thời khóa biểu.'); onClose() }}>Xóa buổi</button>}
          <button type="button" className="button" onClick={onClose}>Hủy</button>
          <button type="submit" className="button primary" disabled={!validTime || conflicts.length > 0}>Lưu lịch</button>
        </div>
      </form>
    </Modal>
  )
}

function Timetable({ sessions, allSessions, classes, onEdit }) {
  const className = id => classes.find(item => item.id === id)?.name || id
  const conflicted = scanConflicts(allSessions)
  const mine = conflicted.filter(item => sessions.includes(item))
  return (
    <>
      <div className={`hm-scan ${mine.length ? 'bad' : 'good'}`} role="status">
        <i className={`fa-solid ${mine.length ? 'fa-triangle-exclamation' : 'fa-shield-halved'}`} aria-hidden="true"></i>
        <div>
          <strong>
            {mine.length
              ? `Đã quét ${sessions.length} buổi: ${mine.length} buổi đang xung đột`
              : `Đã quét ${sessions.length} buổi: không có xung đột phòng hoặc giáo viên`}
          </strong>
          {mine.map(item => (
            <p key={item.id}>
              {className(item.classId)} · {DAYS[item.day]} {item.start}–{item.end}: {conflictText(findConflicts(item, allSessions)[0], className)}
              <button type="button" className="hm-link" onClick={() => onEdit(item)}>Xử lý<i className="fa-solid fa-arrow-right" aria-hidden="true"></i></button>
            </p>
          ))}
        </div>
      </div>
      <div className="hm-week">
        {DAYS.map((day, index) => {
          const items = sessions.filter(item => item.day === index).sort((a, b) => a.start.localeCompare(b.start))
          return (
            <section key={day} className="hm-day" aria-label={day}>
              <h3>{day}<span className="hm-count">{items.length}</span></h3>
              {items.map(item => {
                const bad = conflicted.includes(item)
                return (
                  <button key={item.id} type="button" className={`hm-slot${bad ? ' bad' : ''}`} onClick={() => onEdit(item)}>
                    <span className="hm-slot-time">{item.start}–{item.end}{bad && <i className="fa-solid fa-triangle-exclamation" aria-label="Xung đột"></i>}</span>
                    <strong>{className(item.classId)}</strong>
                    <small><i className="fa-solid fa-door-open" aria-hidden="true"></i>{item.room}</small>
                    <small><i className="fa-solid fa-chalkboard-user" aria-hidden="true"></i>{item.teacher}</small>
                  </button>
                )
              })}
              {!items.length && <p className="hm-day-empty">Trống</p>}
            </section>
          )
        })}
      </div>
    </>
  )
}

export function LessonForm({ lesson, className, onClose, notify }) {
  const [students, setStudents] = useState(lesson.students)
  const [editable, setEditable] = useState(!lesson.done)
  const [saving, setSaving] = useState(false)
  const set = (index, key) => event => {
    const value = event.target.value
    setStudents(current => current.map((item, position) => {
      if (position !== index) return item
      if (key === 'status' && value === 'absent') return {...item,status:value,score:'',comment:''}
      return {...item,[key]:value}
    }))
  }
  const absent = students.filter(item => item.status === 'absent').length
  const attending = students.length - absent
  const missing = students.filter(item => item.status !== 'absent' && !item.comment.trim()).length
  const fillSample = () => {
    setStudents(current => current.map(item => (item.status !== 'absent' && !item.comment.trim()
      ? { ...item, comment: 'Đã tham gia buổi học.' }
      : item)))
  }
  const save = async done => {
    if (saving || !students.length) return
    if (students.some(s=>s.score!=='' && (!/^\d{1,2}(\.\d{1,2})?$/.test(s.score) || +s.score>10))) {
      return notify('Điểm phải từ 0 đến 10, tối đa hai chữ số thập phân.')
    }
    setSaving(true)
    try {
      if (!await saveLesson(lesson.id, students, done)) return
      notify(done ? `Đã lưu kết quả cho ${students.length} học sinh. Phụ huynh có tài khoản liên kết có thể xem.` : 'Đã lưu nháp điểm danh và điểm.')
      onClose()
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal
      wide
      title={`Điểm danh & nhận xét · ${className(lesson.classId)} (${students.length} HS)`}
      description={`${lesson.topic} · GV ${lesson.teacher} · ${lesson.done ? 'Đã ghi nhận' : 'Danh sách đang học'}: ${students.length} học sinh${lesson.done ? '' : ' · Hạn gửi phụ huynh: 24 giờ sau buổi học'}`}
      onClose={onClose}
    >
      <div className="table-wrap">
        <table className="hm-roster">
          <thead>
            <tr><th>STT</th><th>HỌC SINH</th><th>ĐIỂM DANH</th><th>ĐIỂM BTVN</th><th>NHẬN XÉT GỬI PHỤ HUYNH</th></tr>
          </thead>
          <tbody>
            {students.map((item, index) => (
              <tr key={item.studentId}>
                <td>{index + 1}</td>
                <td>
                  <strong>{item.name}</strong> <small>{item.studentId}</small>
                  {item.isNew && <>{' '}<Badge tone="green">Học sinh mới</Badge></>}
                </td>
                <td>
                  <select aria-label={`Điểm danh ${item.name}`} value={item.status} onChange={set(index, 'status')} disabled={saving || !editable}>
                    <option value="present">Có mặt</option>
                    <option value="late">Đi muộn</option>
                    <option value="absent">Vắng</option>
                  </select>
                </td>
                <td><input aria-label={`Điểm ${item.name}`} type="number" min="0" max="10" step="0.01" value={item.score} onChange={set(index, 'score')} disabled={saving || !editable || item.status === 'absent'} placeholder="0–10" /></td>
                <td><input aria-label={`Nhận xét ${item.name}`} maxLength={500} value={item.comment} onChange={set(index, 'comment')} disabled={saving || !editable || item.status === 'absent'} placeholder={item.status === 'absent' ? 'Vắng: hệ thống tự báo phụ huynh' : 'Nhận xét ngắn về buổi học'} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="hm-form-actions">
        {editable ? (
          <>
            <span className="hm-form-note">
              {attending ? `Đã nhận xét ${attending - missing}/${attending} học sinh có mặt hoặc đi muộn.` : 'Không có học sinh tham dự.'}
              {absent > 0 && ` Vắng: ${absent}.`}
              {missing > 0 && ` Còn ${missing} nhận xét.`}

            </span>
            {missing > 0 && (
              <button type="button" className="button small" disabled={saving} onClick={fillSample}>
                <i className="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i>Điền nhanh {missing} HS còn lại
              </button>
            )}
            {!lesson.done && <button type="button" className="button" disabled={saving || !students.length} onClick={() => save(false)}>Lưu nháp</button>}
            <button type="button" className="button primary" disabled={saving || missing > 0 || !students.length} onClick={() => save(true)}><i className="fa-solid fa-paper-plane" aria-hidden="true"></i>Gửi phụ huynh</button>
          </>
        ) : (
          <>
            <span className="hm-form-note">Đã ghi nhận {students.length} học sinh, trong đó {absent} vắng. {lesson.legacy && 'Dữ liệu lịch sử, chỉ dùng để tra cứu.'}</span>
            {!lesson.legacy && <button type="button" className="button" onClick={() => setEditable(true)}>Mở lại để chỉnh sửa</button>}
            <button type="button" className="button primary" onClick={onClose}>Đóng</button>
          </>
        )}
      </div>
    </Modal>
  )
}

export function SlaBoard({ lessons, className, onOpen }) {
  if (!lessons.length) return <Empty>Chưa có buổi học nào cần nhận xét.</Empty>
  return (
    <ul className="hm-sla-list">
      {lessons.map(lesson => {
        const sla = lessonSla(lesson)
        const marked = lesson.legacy ? lesson.students.length : lesson.students.filter(item => item.comment.trim() || item.status === 'absent').length
        const newCount = lesson.students.filter(item => item.isNew).length
        return (
          <li key={lesson.id} className={`hm-sla hm-sla-${sla.state}`}>
            <span className={`hm-activity-icon hm-${slaTone[sla.state]}`}><i className={`fa-solid ${slaIcon[sla.state]}`} aria-hidden="true"></i></span>
            <div>
              <strong>{className(lesson.classId)} · {lesson.topic}</strong>
              <small>
                {lesson.id} · GV {lesson.teacher} · {lesson.done ? 'Đã ghi nhận' : 'Đang học'}: {lesson.students.length} HS{lesson.date && ` · ${lesson.date}`}
                {newCount > 0 && ` · +${newCount} HS mới`}
              </small>
            </div>
            <div className="hm-cell-progress">
              <Progress value={percent(marked, lesson.students.length)} tone={sla.state === 'late' ? 'red' : 'green'} label={`Tiến độ nhận xét ${lesson.id}`} />
              <span>{marked}/{lesson.students.length}</span>
            </div>
            <Badge tone={slaTone[sla.state]} icon={slaIcon[sla.state]}>{sla.label}</Badge>
            <button type="button" className="button small" disabled={!lesson.students.length} onClick={() => onOpen(lesson)}>{lesson.done ? 'Xem' : 'Nhập điểm & nhận xét'}</button>
          </li>
        )
      })}
    </ul>
  )
}

const PROPOSAL_STATUS = { pending: ['Chờ duyệt', 'amber'], approved: ['Đã duyệt', 'green'], rejected: ['Từ chối', 'red'] }

// Quản lý duyệt đề xuất dạy bù/dạy thay: chọn phòng trống, lịch tự thêm vào thời khóa biểu, giáo viên và phụ huynh được báo.
function ProposalRow({ proposal, className, sessions, notify }) {
  const candidate = { ...proposal, id: undefined }
  const rooms = freeRooms(candidate, sessions)
  const [room, setRoom] = useState(rooms.includes(proposal.room) ? proposal.room : rooms[0] || proposal.room)
  const decide = approve => {
    const result = decideProposal(proposal.id, approve, room)
    if (result.ok) notify(approve ? `Đã duyệt ${proposal.id}: thêm buổi vào thời khóa biểu, báo giáo viên và phụ huynh.` : `Đã từ chối đề xuất ${proposal.id}.`)
    else if (result.conflicts) notify(`Không duyệt được: ${room} hoặc giáo viên đang trùng lịch. Hãy chọn phòng khác.`)
  }
  return (
    <li className="hm-ticket">
      <div className="hm-ticket-head"><strong>{proposal.id}</strong><Badge tone="slate">{proposal.type}</Badge><Badge tone={PROPOSAL_STATUS[proposal.status][1]}>{PROPOSAL_STATUS[proposal.status][0]}</Badge></div>
      <p>GV {proposal.teacher} · {className(proposal.classId)} · {DAYS[proposal.day]} {proposal.start}–{proposal.end} · {proposal.branch}</p>
      <div className="hm-ticket-foot">
        <span><i className="fa-solid fa-quote-left" aria-hidden="true"></i>{proposal.reason}</span>
        {proposal.status === 'pending' ? (
          <>
            <label className="hm-inline-select">
              <span className="hm-sr">Phòng cho đề xuất {proposal.id}</span>
              <select value={room} onChange={event => setRoom(event.target.value)}>
                {ROOMS.map(item => <option key={item} value={item} disabled={!rooms.includes(item)}>{item}{rooms.includes(item) ? '' : ' (bận)'}</option>)}
              </select>
            </label>
            <button type="button" className="button small" onClick={() => decide(false)}>Từ chối</button>
            <button type="button" className="button small primary" onClick={() => decide(true)}>Duyệt</button>
          </>
        ) : <span>Phòng {proposal.room}{proposal.decidedBy ? ` · ${proposal.decidedBy} xử lý` : ''}</span>}
      </div>
    </li>
  )
}

function ProposalInbox({ proposals, className, sessions, notify }) {
  if (!proposals.length) return <Empty icon="fa-calendar-plus">Chưa có đề xuất dạy bù hoặc dạy thay nào.</Empty>
  return <ul className="hm-ticket-list">{proposals.map(item => <ProposalRow key={item.id} proposal={item} className={className} sessions={sessions} notify={notify} />)}</ul>
}

function ClassProposalInbox({ proposals, role, notify }) {
  if (!proposals.length) return <Empty icon="fa-chalkboard">Chưa có đề xuất mở lớp nào.</Empty>
  return (
    <ul className="hm-ticket-list">
      {proposals.map(item => (
        <li key={item.id} className="hm-ticket">
          <div className="hm-ticket-head">
            <strong>{item.id}</strong>
            <Badge tone="blue">{item.group}</Badge>
            <Badge tone={PROPOSAL_STATUS[item.status][1]}>{PROPOSAL_STATUS[item.status][0]}</Badge>
          </div>
          <p>
            <strong>{item.name}</strong> · GV {item.teacher} · Cơ sở {item.branch} · Tối đa {item.capacity} HS
          </p>
          {item.note && <p><small>Ghi chú: {item.note}</small></p>}
          <div className="hm-ticket-foot">
            <span><i className="fa-solid fa-user-tie" aria-hidden="true"></i>Đề xuất bởi: {item.proposedBy}</span>
            <span><i className="fa-solid fa-calendar" aria-hidden="true"></i>{formatDate(item.at)}</span>
            {item.status === 'pending' && role === 'admin' ? (
              <>
                <button
                  type="button"
                  className="button small"
                  onClick={() => {
                    if (decideClassProposal(item.id, false).ok) notify(`Đã từ chối đề xuất mở lớp ${item.name}.`)
                  }}
                >
                  Từ chối
                </button>
                <button
                  type="button"
                  className="button small primary"
                  onClick={() => {
                    const res = decideClassProposal(item.id, true)
                    if (res.ok) notify(`Đã duyệt mở lớp ${item.name} (${res.createdClass.id}) và thông báo cho ${item.proposedBy}.`)
                  }}
                >
                  Duyệt mở lớp
                </button>
              </>
            ) : item.status === 'pending' ? (
              <span>Đang chờ Ban giám đốc phê duyệt</span>
            ) : (
              <span>{item.decidedBy ? `${item.decidedBy} xử lý` : ''}{item.createdClassId ? ` · Mã lớp ${item.createdClassId}` : ''}</span>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

export default function EducationModule({ role, notify }) {
  const store = useStore()
  const [tab, setTab] = useState('timetable')
  const [branch, setBranch] = useState('all')
  const [classFilter, setClassFilter] = useState('all')
  const [editing, setEditing] = useState(null)
  const [lesson, setLesson] = useState(null)
  const [dialog, setDialog] = useState('')
  const scope = role === 'admin' ? branch : myBranch()

  const classes = store.classes.filter(item => scope === 'all' || item.branch === scope)
  const sessions = store.sessions.filter(item => scope === 'all' || item.branch === scope)
  const students = store.students.filter(item => scope === 'all' || item.branch === scope || classes.some(c => c.id === item.classId))
  const className = id => store.classes.find(item => item.id === id)?.name || id
  const lessons = store.lessons.filter(item => classes.some(entry => entry.id === item.classId))
  const conflicts = scanConflicts(store.sessions).filter(item => sessions.includes(item))
  const slaStates = lessons.filter(l=>!l.legacy && l.students.length).map(item => lessonSla(item).state)
  const late = slaStates.filter(state => state === 'late').length
  const onTime = percent(slaStates.filter(state => state !== 'late').length, slaStates.length)
  const seats = classes.reduce((sum, item) => sum + item.capacity, 0)
  const firstClass = classes[0] || store.classes[0]
  const proposals = store.proposals.filter(item => scope === 'all' || item.branch === scope)
  const waiting = proposals.filter(item => item.status === 'pending').length
  const classProposals = (store.classProposals || []).filter(item => scope === 'all' || item.branch === scope)
  const waitingClasses = classProposals.filter(item => item.status === 'pending').length

  const openClassRoster = classId => {
    setClassFilter(classId)
    setTab('students')
  }

  return (
    <>
      <PageHead title="Học vụ & Đào tạo" description="Hồ sơ học viên, lớp học, thời khóa biểu tự quét xung đột và điểm danh / nhận xét đồng bộ sĩ số.">
        <button type="button" className="button" onClick={() => setDialog('student')}><i className="fa-solid fa-user-plus" aria-hidden="true"></i>Thêm học viên</button>
        <button type="button" className="button" onClick={() => setDialog('class')}><i className="fa-solid fa-chalkboard" aria-hidden="true"></i>{role === 'manager' ? 'Đề xuất tạo lớp' : 'Tạo lớp'}</button>
        <button type="button" className="button primary" onClick={() => setEditing({ classId: firstClass.id, day: 0, start: '18:00', end: '19:30', room: ROOMS[0], teacher: firstClass.teacher, branch: firstClass.branch })}>
          <i className="fa-solid fa-calendar-plus" aria-hidden="true"></i>Xếp buổi học
        </button>
      </PageHead>

      <div className="kpi-grid">
        <Kpi label="Lớp đang mở" value={classes.length} icon="fa-chalkboard" note={`${students.length} hồ sơ học viên · ${new Set(classes.map(item => item.teacher)).size} giáo viên`} />
        <Kpi label="Tỷ lệ lấp đầy" value={percent(classes.reduce((sum, item) => sum + item.size, 0), seats)} unit="%" icon="fa-users" note={`${classes.reduce((sum, item) => sum + item.size, 0)}/${seats} chỗ trên các lớp`} />
        <Kpi label="Xung đột lịch / phòng" value={conflicts.length} icon="fa-triangle-exclamation" tone={conflicts.length ? 'bad' : 'good'} note={conflicts.length ? 'Cần xử lý trước khi công bố lịch' : `${sessions.length} buổi/tuần đã quét sạch`} />
        <Kpi label="Nhận xét đúng hạn 24h" value={onTime} unit="%" icon="fa-stopwatch" tone={late ? 'warn' : 'good'} note={late ? `${late} buổi đã quá hạn SLA` : 'Không có buổi nào quá hạn'} />
      </div>

      <article className="card hm-panel">
        <div className="hm-toolbar">
          <Tabs label="Phân hệ học vụ" value={tab} onChange={setTab} tabs={[
            ['timetable', 'Thời khóa biểu', conflicts.length || undefined],
            ['sla', 'Điểm danh & SLA 24h', lessons.filter(item => !item.done).length],
            ['classes', 'Lớp học', classes.length],
            ['students', 'Hồ sơ học viên', students.length],
            ['proposals', 'Đề xuất dạy bù', waiting || undefined],
            ['class-proposals', 'Đề xuất mở lớp', waitingClasses || undefined],
          ]} />
          <div className="hm-filters">
            {role !== 'admin'
              ? <BranchFilter role={role} />
              : (
                <label className="hm-select">
                  <span className="hm-sr">Cơ sở</span>
                  <i className="fa-solid fa-location-dot" aria-hidden="true"></i>
                  <select value={branch} onChange={event => { setBranch(event.target.value); setClassFilter('all') }}>
                    <option value="all">Tất cả 5 cơ sở</option>
                    {BRANCHES.map(item => <option key={item}>{item}</option>)}
                  </select>
                </label>
              )}
          </div>
        </div>
        {tab === 'timetable' && <Timetable sessions={sessions} allSessions={store.sessions} classes={store.classes} onEdit={setEditing} />}
        {tab === 'sla' && <>
          {classes.filter(c=>c.size && !lessons.some(l=>l.classId===c.id && !l.done)).map(c=><button key={c.id} className="button small" onClick={()=>startLesson(c.id)}>Tạo buổi mới · {c.name}</button>)}
          <SlaBoard lessons={lessons} className={className} onOpen={setLesson} />
        </>}
        {tab === 'classes' && <ClassTable classes={classes} onViewRoster={openClassRoster} />}
        {tab === 'students' && (
          <StudentDirectory
            students={students}
            allClasses={classes.length ? classes : store.classes}
            transferableClasses={role === 'admin' ? store.classes : classes}
            store={store}
            notify={notify}
            classFilter={classFilter}
            setClassFilter={setClassFilter}
          />
        )}
        {tab === 'proposals' && <ProposalInbox proposals={proposals} className={className} sessions={store.sessions} notify={notify} />}
        {tab === 'class-proposals' && <ClassProposalInbox proposals={classProposals} role={role} notify={notify} />}
      </article>

      {editing && <SessionForm initial={editing} classes={store.classes} sessions={store.sessions} notify={notify} onClose={() => setEditing(null)} />}
      {lesson && <LessonForm lesson={lesson} className={className} notify={notify} onClose={() => setLesson(null)} />}
      {dialog === 'student' && (
        <StudentForm
          role={role}
          onClose={() => setDialog('')}
          onCreated={() => {
            setClassFilter('all')
            setTab('students')
          }}
        />
      )}
      {dialog === 'class' && <ClassForm role={role} onClose={() => setDialog('')} onProposed={() => setTab('class-proposals')} />}
    </>
  )
}
