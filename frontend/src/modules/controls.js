import { useEffect, useState } from 'react'
import { myBranch } from './store'

export function useNow() {
  const [now,setNow]=useState(Date.now)
  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),60000)
    return ()=>clearInterval(timer)
  },[])
  return now
}

export { money, percent, initials } from './format'

// Ban giám đốc xem được cả 5 cơ sở; các vai trò còn lại chỉ thấy cơ sở gắn trên tài khoản.
export const branchScope = role => (role === 'admin' ? 'all' : myBranch())
export const inScope = (item, branch) => branch === 'all' || item.branch === branch

// ---- Kênh phát toast và điều hướng dùng chung (không cần truyền prop qua nhiều tầng) ----
export const toastListeners = new Set()
export const toast = (message, action) => toastListeners.forEach(listener => listener({ id: Math.random(), message, action }))
const navListeners = new Set()
export const navigate = tab => navListeners.forEach(listener => listener(tab))
export function useNavigation(handler) {
  useEffect(() => {
    navListeners.add(handler)
    return () => navListeners.delete(handler)
  }, [handler])
}

export function usePager(rows, size = 6) {
  const [page, setPage] = useState(1)
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const current = Math.min(page, pages)
  return { rows: rows.slice((current - 1) * size, current * size), page: current, pages, setPage, total: rows.length, size }
}
