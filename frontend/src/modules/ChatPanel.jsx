import { useEffect, useRef, useState } from 'react'
import { ROLE_LABELS, answerChat, addTicket, useStore } from './store'
import { api } from '../api/client'

const GREETING = { sender: 'assistant', text: 'Xin chào! Mình là trợ lý Hòa Ma, trực 24/7. Bạn có thể xin nghỉ, đổi lớp, hỏi học phí hoặc gửi phản ánh; mình chỉ gửi yêu cầu khi bạn xác nhận.' }
const SUGGESTIONS = ['Con tôi ốm, xin nghỉ học', 'Học phí được tính thế nào?', 'Hai học sinh trùng tên thì sao?', 'Tôi muốn đổi ca học']

export default function ChatPanel({ actor }) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([GREETING])
  const [input, setInput] = useState('')
  const [pending, setPending] = useState(false)
  const [draft, setDraft] = useState(null)
  const [external, setExternal] = useState(false)
  const { students, classes } = useStore()
  const kids = students.filter(s => s.parent === actor.username)
  const child = kids.find(s => s.id === draft?.studentId)
  const label = s => [s.name, s.id, classes.find(c => c.id === s.classId)?.name, s.branch].filter(Boolean).join(' · ')
  const eligible = s => draft?.type !== 'Xin nghỉ' || (s.status === 'Đang học' && s.classId)
  const end = useRef(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [messages, pending, open, draft, external])
  const say = (text, sender = 'assistant') => setMessages(current => [...current, { sender, text }])
  const ask = async question => {
    const text = question.trim()
    if (!text || pending || draft) return
    setInput('')
    say(text, 'user')
    if (external) {
      setPending(true)
      setExternal(false)
      try { say('Gemini · ' + (await api('/crm/gemini', { question: text })).reply) }
      catch (error) { say(error.message) }
      finally { setPending(false) }
      return
    }
    const { reply, type } = answerChat(text)
    say(reply)
    if (!type || actor.role !== 'parent') return
    if (!kids.length) return say('Tài khoản chưa liên kết học sinh. Vui lòng liên hệ giáo vụ.')
    setDraft({ type, content: text, studentId: kids.length === 1 ? kids[0].id : '' })
  }
  const submit = async () => {
    if (!child || !eligible(child) || pending) return
    setPending(true)
    const ticket = await addTicket({ ...draft, student: child.name, parentUser: actor.username, parent: actor.name, channel: 'Chatbot' })
    setPending(false)
    setDraft(null)
    say(ticket ? `Đã gửi yêu cầu ${ticket.id} (${draft.type}) cho ${label(child)}. Cơ sở sẽ phản hồi trong 24 giờ.` :
      'Chưa xác nhận được kết quả. Hãy kiểm tra mục Yêu cầu hỗ trợ trước khi thử lại.')
  }

  return (
    <>
      <button className="ai-launcher" type="button" aria-label={open ? 'Đóng trợ lý AI' : 'Mở trợ lý AI'} aria-expanded={open} onClick={() => setOpen(!open)}>
        <i className="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i>
        {!open && <span className="ai-launcher-label">Trợ lý Hòa Ma AI</span>}
      </button>
      <section className="ai-panel" role="dialog" aria-label="Trợ lý Hòa Ma AI" hidden={!open}>
        <header className="ai-header">
          <span className="ai-mark"><i className="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i></span>
          <div className="ai-title"><strong>Trợ lý Hòa Ma AI <span className="tag">24/7</span></strong><small>{ROLE_LABELS[actor.role]} · {actor.name}</small></div>
          <button className="ai-clear" type="button" aria-label="Hội thoại mới" disabled={pending} onClick={() => { setMessages([GREETING]); setDraft(null); setInput(''); setExternal(false) }}><i className="fa-solid fa-rotate-right" aria-hidden="true"></i></button>
          <button className="ai-close" type="button" aria-label="Đóng" onClick={() => setOpen(false)}><i className="fa-solid fa-xmark" aria-hidden="true"></i></button>
        </header>
        <div className="ai-scope">{external ? 'Chỉ câu hỏi tiếp theo sẽ gửi tới Google Gemini. Không nhập thông tin cá nhân.' : 'Trợ lý trung tâm · Xin nghỉ, đổi lớp, học phí và hỗ trợ.'}</div>
        <div className="ai-messages" aria-live="polite">
          {messages.map((message, index) => <div key={index} className={`ai-message${message.sender === 'user' ? ' user' : ''}`}>{message.text}</div>)}
          {draft && !pending && <div className="ai-message ai-choice">
            {!child ? <>
              <strong>{draft.type === 'Xin nghỉ' ? 'Bạn muốn xin nghỉ cho con nào?' : 'Yêu cầu này dành cho con nào?'}</strong>
              {kids.map(s => <button type="button" key={s.id} disabled={!eligible(s)} onClick={() => setDraft({ ...draft, studentId: s.id })}>{label(s)}{!eligible(s) && ' · Chưa có lớp đang học'}</button>)}
            </> : <>
              <strong>{draft.type} · {label(child)}</strong>
              {eligible(child) ? <>
                <label>Nội dung{draft.type === 'Xin nghỉ' && ' (bổ sung ngày, buổi nghỉ nếu cần)'}
                  <textarea rows={2} maxLength={1000} value={draft.content} onChange={e => setDraft({ ...draft, content: e.target.value })} />
                </label>
                <button className="confirm" type="button" disabled={!draft.content.trim()} onClick={submit}>{draft.type === 'Xin nghỉ' ? 'Gửi đơn xin nghỉ' : 'Gửi yêu cầu'}</button>
              </> : 'Học viên chưa có lớp đang học.'}
              {kids.length > 1 && <button type="button" onClick={() => setDraft({ ...draft, studentId: '' })}>Chọn lại</button>}
            </>}
            <button type="button" onClick={() => setDraft(null)}>Hủy</button>
          </div>}
          {pending && <div className="ai-message typing">Đang xử lý…</div>}
          <span ref={end}></span>
        </div>
        {!draft && !pending && <>
        <div className="ai-suggestions">
          <button className="ai-suggestion" type="button" onClick={() => { setExternal(!external); setInput('') }}>{external ? 'Quay lại trợ lý trung tâm' : 'Hỏi Gemini'}</button>
          {!external && SUGGESTIONS.map(item => <button key={item} className="ai-suggestion" type="button" onClick={() => ask(item)}>{item}</button>)}
        </div>
        <form className="ai-compose" onSubmit={event => { event.preventDefault(); ask(input) }}>
          <label className="hm-sr" htmlFor="ai-input">Câu hỏi cho trợ lý</label>
          <textarea id="ai-input" rows={1} value={input} maxLength={1000} placeholder={external ? "Hỏi Gemini về kiến thức chung…" : "Nhập câu hỏi…"} onChange={event => setInput(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); ask(input) } if (event.key === 'Escape') setOpen(false) }} />
          <button className="ai-send" type="submit" aria-label="Gửi câu hỏi"><i className="fa-solid fa-arrow-up" aria-hidden="true"></i></button>
        </form>
        <div className="ai-disclaimer">Gemini có thể trả lời sai và không thể tạo đơn.</div>
        </>}
      </section>
    </>
  )
}
