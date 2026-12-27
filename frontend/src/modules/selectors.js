// Mọi con số trên Dashboard, Tài chính, Báo cáo đều tính từ kho dữ liệu qua các hàm này.
import { GRADE_GROUPS, invoiceState, invoiceTotal, monthKey } from './store.js'

const sum = (items, pick) => items.reduce((total, item) => total + pick(item), 0)
export const inBranch = (item, branch) => !branch || branch === 'all' || item.branch === branch
const orgOf = (state, branch) => state.org.filter(item => inBranch(item, branch))

export const studentCount = (state, branch) => sum(orgOf(state, branch), item => sum(item.groups, count => count) + (item.unclassified || 0))
export const classCount = (state, branch) => sum(orgOf(state, branch), item => item.classes)
export function groupBreakdown(state, branch) {
  const rows = orgOf(state, branch)
  const groups = GRADE_GROUPS.map((label, index) => ({ label, value: sum(rows, item => item.groups[index]) }))
  const unclassified = sum(rows, item => item.unclassified || 0)
  if (unclassified) groups.push({label:'Chưa phân khối',value:unclassified})
  return groups
}
export const monthTotal = (state, branch, type, key = monthKey()) => sum(
  state.transactions.filter(item => item.type === type && monthKey(item.at) === key && inBranch(item, branch)), item => item.amount)
export const unpaidInvoices = (state, branch) => state.invoices.filter(item => item.status !== 'paid' && inBranch(item, branch))
export const overdueInvoices = (state, branch, now = Date.now()) => unpaidInvoices(state, branch).filter(item => invoiceState(item, now) === 'overdue')
export const debtTotal = (state, branch) => sum(unpaidInvoices(state, branch), invoiceTotal)
export const payrollPending = (state, branch) => state.staff.filter(item => item.payroll === 'Chờ duyệt' && inBranch(item, branch))
export const payrollTotal = (state, branch) => sum(payrollPending(state, branch), item => item.salary) * 1e6

// Sum exact VND per branch. Never estimate a branch using its current share of students.
export function monthlyHistory(state, branch) {
  return state.history.map(({label,branches}) => {
    const rows=branches.filter(row=>inBranch(row,branch))
    return {label,students:sum(rows,r=>r.students),income:sum(rows,r=>r.income),expense:sum(rows,r=>r.expense)}
  })
}
