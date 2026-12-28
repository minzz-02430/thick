import { useSyncExternalStore } from 'react'
import { api } from '../api/client'
import { createModel } from '../../../backend/src/crm/domain.mjs'
export * from '../../../backend/src/crm/domain.mjs'

export const DEMO_MODE = false
export const setViewAs = () => {}
export const resetStore = () => false
let actor = null, state = {}, revision = 0, generation = 0, pending = 0
let queue = Promise.resolve()
let notify = message => console.warn(message)
export const setDenyHandler = fn => { notify = fn }
const listeners = new Set()
const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn) }
const emit = () => listeners.forEach(fn => fn())
export const useStore = () => useSyncExternalStore(subscribe, () => state)
export const useActor = () => useSyncExternalStore(subscribe, () => actor)
export const useSaving = () => useSyncExternalStore(subscribe, () => pending > 0)

function apply(data) {
  actor = data.actor
  state = data.state
  revision = data.revision
  emit()
}
function clear() {
  generation++
  actor = null
  state = {}
  revision = 0
  emit()
}
async function restore() {
  const stamp = generation
  const base = revision
  try {
    const data = await api('/crm')
    if (stamp === generation && base === revision && !pending) apply(data)
  } catch (error) {
    if (stamp === generation && error.status === 401) clear()
    if (error.status !== 401) throw error
  }
}
export const ready = restore().catch(error => console.warn(error.message))
window.addEventListener('focus', () => {
  if (actor && !actor.mustChange && !pending) restore().catch(e => notify(e.message))
})
window.addEventListener('beforeunload', event => {
  if (pending) { event.preventDefault(); event.returnValue = true }
})
const fail = error => ({ ok: false, message: error.message })
export async function login(username, password) {
  try {
    generation++
    const { user } = await api('/auth/login', { username: username.trim(), password })
    if (user.mustChangePassword) {
      actor = { ...user, mustChange:true }
      emit()
    } else {
      apply(await api('/crm'))
    }
    return { ok:true }
  } catch(error) { clear(); return fail(error) }
}
export async function logout() {
  await queue
  try { await api('/auth/logout', {}) }
  catch (error) { if (error.status !== 401) { notify(error.message); return } }
  clear()
}
export async function changePassword(currentPassword, newPassword) {
  try {
    await api('/auth/change-password', { currentPassword, newPassword })
    apply(await api('/crm'))
    return { ok:true }
  } catch(error) { return fail(error) }
}
export async function registerParent({username, email, name, phone, password}) {
  try {
    await api('/auth/register',{ username, email, name, phone, password, role:'parent' })
    return { ok:true, linked:false }
  } catch(error) { return fail(error) }
}
export async function createAccount(values) {
  try {
    await queue
    const { user, tempPassword } = await api('/admin/users',{...values,role:values.role==='teacher'?'tutor':values.role})
    await restore()
    return {ok:true, username:user.email, temp:tempPassword}
  } catch(error) { return fail(error) }
}
async function editUser(username,patch) {
  try {
    await queue
    const row=state.accounts.find(a=>a.username===username)
    const result=await api('/crm/users/'+row.dbId,patch,'PATCH')
    await restore()
    return {ok:true,...result}
  } catch(error) { notify(error.message); return fail(error) }
}
export const resetAccountPassword = name => editUser(name,{reset:true})
export const patchAccountByAdmin = async (name,patch) => (await editUser(name,patch)).ok

// Optimistic rendering with serialized server commands. Never submit a client snapshot.
const model = () => createModel(state, actor, revision, notify)
function dispatch(action,args) {
  const instance = model()
  const result = instance[action](...args)
  const next = instance.snapshot()
  if (next === state) return result
  const expected = revision
  const stamp = generation
  const previous = state
  state = next
  revision++
  pending++
  emit()
  queue = queue.then(async () => {
    if (generation !== stamp) return
    try {
      const data = await api('/crm/actions', { action, args, revision:expected,
        seenThrough:action==='markThreadSeen' ? previous.threads.find(t=>t.id===args[0])?.lastAt : undefined })
      if (generation === stamp && revision === expected+1) apply(data)
      return generation === stamp
    } catch (error) {
      if (generation !== stamp) return
      generation++
      state = previous
      revision = expected
      if (error.status === 401) clear()
      else {
        try { apply(await api('/crm')) } catch { clear() }
      }
      notify('Không thể xác nhận thay đổi. ' + error.message)
    }
  }).finally(() => { pending--; emit() })
  // Keep the editor open until the API accepts the roster and comments.
  if (action === 'addTicket' && actor.role === 'parent') return queue.then(ok => ok ? result : null)
  return action === 'saveLesson' ? queue : result
}
export const myBranch = (...args) => model().myBranch(...args)
export const allowed = (...args) => model().allowed(...args)
export const notesFor = (...args) => model().notesFor(...args)
export const findClassForLead = (...args) => model().findClassForLead(...args)
export const findDuplicateLead = (...args) => model().findDuplicateLead(...args)
export const findConflicts = (...args) => model().findConflicts(...args)
export const freeRooms = (...args) => model().freeRooms(...args)
export const scanConflicts = (...args) => model().scanConflicts(...args)
export const lessonSla = (...args) => model().lessonSla(...args)
export const ticketSla = (...args) => model().ticketSla(...args)
export const invoiceTotal = (...args) => model().invoiceTotal(...args)
export const invoiceState = (...args) => model().invoiceState(...args)
export const transferNote = (...args) => model().transferNote(...args)
export const contactsFor = (...args) => model().contactsFor(...args)
export const threadsFor = (...args) => model().threadsFor(...args)
export const isUnread = (...args) => model().isUnread(...args)
export const assigneesFor = (...args) => model().assigneesFor(...args)
export const SHIFTS = model().SHIFTS
export const RENEWAL_STATUSES = model().RENEWAL_STATUSES
export const shiftClashes = (...args) => model().shiftClashes(...args)
export const markRead = (...args) => dispatch('markRead', args)
export const markAllRead = (...args) => dispatch('markAllRead', args)
export const saveSettings = (...args) => dispatch('saveSettings', args)
export const addLead = (...args) => dispatch('addLead', args)
export const moveLead = (...args) => dispatch('moveLead', args)
export const toggleActivity = (...args) => dispatch('toggleActivity', args)
export const addActivity = (...args) => dispatch('addActivity', args)
export const addStudent = (...args) => dispatch('addStudent', args)
export const setStudentStatus = (...args) => dispatch('setStudentStatus', args)
export const assignStudentClass = (...args) => dispatch('assignStudentClass', args)
export const addClass = (...args) => dispatch('addClass', args)
export const proposeClass = (...args) => dispatch('proposeClass', args)
export const decideClassProposal = (...args) => dispatch('decideClassProposal', args)
export const addStaff = (...args) => dispatch('addStaff', args)
export const updateStaff = (...args) => dispatch('updateStaff', args)
export const removeStaff = (...args) => dispatch('removeStaff', args)
export const approvePayroll = (...args) => dispatch('approvePayroll', args)
export const requestPayrollApproval = (...args) => dispatch('requestPayrollApproval', args)
export const saveSession = (...args) => dispatch('saveSession', args)
export const removeSession = (...args) => dispatch('removeSession', args)
export const setTarget = (...args) => dispatch('setTarget', args)
export const startLesson = (...args) => dispatch('startLesson', args)
export const saveLesson = (...args) => dispatch('saveLesson', args)
export const addProposal = (...args) => dispatch('addProposal', args)
export const decideProposal = (...args) => dispatch('decideProposal', args)
export const addTicket = (...args) => dispatch('addTicket', args)
export const setTicket = (...args) => dispatch('setTicket', args)
export const answerChat = (...args) => model().answerChat(...args)
export const addTransaction = (...args) => dispatch('addTransaction', args)
export const removeTransaction = (...args) => dispatch('removeTransaction', args)
export const remindInvoices = (...args) => dispatch('remindInvoices', args)
export const payInvoice = (...args) => dispatch('payInvoice', args)
export const confirmInvoice = (...args) => dispatch('confirmInvoice', args)
export const openThread = (...args) => dispatch('openThread', args)
export const sendMessage = (...args) => dispatch('sendMessage', args)
export const markThreadSeen = (...args) => dispatch('markThreadSeen', args)
export const addTask = (...args) => dispatch('addTask', args)
export const patchTask = (...args) => dispatch('patchTask', args)
export const assignShift = (...args) => dispatch('assignShift', args)
export const removeShift = (...args) => dispatch('removeShift', args)
export const importStaff = (...args) => dispatch('importStaff', args)
export const updateTransaction = (...args) => dispatch('updateTransaction', args)
export const restoreTransaction = (...args) => dispatch('restoreTransaction', args)
export const toggleAutomation = (...args) => dispatch('toggleAutomation', args)
export const scheduleRenewal = (...args) => dispatch('scheduleRenewal', args)
export const setRenewal = (...args) => dispatch('setRenewal', args)
