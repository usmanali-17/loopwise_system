export default function Loading() {
  return <div role="status" aria-label="Loading" className="animate-pulse space-y-6"><div className="h-9 w-56 rounded-control bg-line" /><div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[1, 2, 3, 4].map((i) => <div key={i} className="h-28 rounded-panel bg-line" />)}</div><div className="h-72 rounded-panel bg-line" /></div>;
}
