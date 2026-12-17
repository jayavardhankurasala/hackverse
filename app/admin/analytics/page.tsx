'use client'

import { useEffect, useState } from 'react'
import { getDemoRequests, syncRequestsFromSupabase } from '@/lib/demo/demo-service'
import type { DemoRequest } from '@/lib/demo/types'
import { LoadingState } from '@/components/ui/LoadingState'

export default function AnalyticsPage() {
  const [requests, setRequests] = useState<DemoRequest[] | null>(null)
  useEffect(() => {
    const refresh = () => setRequests([...getDemoRequests()])
    window.addEventListener('demo-data-changed', refresh)
    void syncRequestsFromSupabase().then(refresh)
    return () => window.removeEventListener('demo-data-changed', refresh)
  }, [])
  if (!requests) return <LoadingState message="Loading analytics..." />
  const resolved = requests.filter(r => r.status === 'RESOLVED' || r.status === 'CLOSED')
  const durations = resolved.filter(r => r.resolvedAt && Date.parse(r.resolvedAt) >= Date.parse(r.createdAt))
    .map(r => (Date.parse(r.resolvedAt!) - Date.parse(r.createdAt)) / 3600000)
  const mean = durations.length ? (durations.reduce((a,b) => a+b, 0) / durations.length).toFixed(1) + ' h' : 'No data'
  const categories = [...new Set(requests.map(r => r.category))].map(name => ({
    name, count: requests.filter(r => r.category === name).length,
  })).sort((a,b) => b.count-a.count)
  const buildings = [...new Set(requests.map(r => r.building || 'Unspecified'))].map(name => ({
    name, count: requests.filter(r => (r.building || 'Unspecified') === name).length,
  })).sort((a,b) => b.count-a.count)
  return <main className="space-y-6">
    <h1 className="text-2xl font-bold">Campus analytics</h1>
    <section aria-label="Request statistics" className="grid gap-4 sm:grid-cols-3">
      {[['Total requests', requests.length], ['Resolved or closed', resolved.length], ['Mean resolution time', mean]].map(([label,value]) =>
        <div key={label} className="rounded-xl border bg-white p-5"><h2 className="text-sm text-slate-600">{label}</h2><p className="text-2xl font-bold">{value}</p></div>)}
    </section>
    {[['Requests by category', categories], ['Requests by building', buildings]].map(([title, rows]) =>
      <section key={String(title)} className="rounded-xl border bg-white p-5">
        <h2 className="mb-4 text-lg font-bold">{String(title)}</h2>
        {Array.isArray(rows) && rows.length === 0 && <p>No requests recorded.</p>}
        {Array.isArray(rows) && rows.map(row => <div key={row.name} className="mb-3 flex justify-between gap-4"><span>{row.name}</span><strong>{row.count}</strong></div>)}
      </section>)}
  </main>
}
