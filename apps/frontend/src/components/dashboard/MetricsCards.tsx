'use client';
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import type { DashboardMetrics, InferenceLog } from '@inferlog/shared';
import { format } from 'date-fns';

// Metric cards
export function MetricsCards({ metrics }: { metrics: DashboardMetrics }) {
  const cards = [
    { label: 'Total requests', value: metrics.totalRequests.toLocaleString(), sub: 'all time in range' },
    { label: 'Avg latency', value: `${metrics.avgLatencyMs}ms`, sub: 'success only' },
    { label: 'Error rate', value: `${(metrics.errorRate * 100).toFixed(1)}%`, sub: 'errors / total', alert: metrics.errorRate > 0.05 },
    { label: 'Throughput', value: `${metrics.throughputPerMinute.toFixed(2)}/min`, sub: 'avg requests per min' },
  ];
  return (
    <div className="grid grid-cols-4 gap-4">
      {cards.map((c) => (
        <div key={c.label} className="bg-neutral-50 rounded-xl px-4 py-4 border border-neutral-100">
          <p className="text-[11px] text-neutral-400 mb-1">{c.label}</p>
          <p className={`text-2xl font-medium ${c.alert ? 'text-red-600' : 'text-neutral-800'}`}>{c.value}</p>
          <p className="text-[11px] text-neutral-400 mt-1">{c.sub}</p>
        </div>
      ))}
    </div>
  );
}

// Latency line chart
export function LatencyChart({ data }: { data: { hour: string; avgLatencyMs: number }[] }) {
  const formatted = data.map((d) => ({
    ...d,
    label: format(new Date(d.hour), 'HH:mm'),
  }));
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={formatted} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
        <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#9ca3af' }} />
        <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} />
        <Tooltip formatter={(v: number) => [`${v}ms`, 'Avg latency']} labelStyle={{ fontSize: 11 }} contentStyle={{ fontSize: 11 }} />
        <Line type="monotone" dataKey="avgLatencyMs" stroke="#2563eb" strokeWidth={2} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

// Provider pie chart
const COLORS = { anthropic: '#2563eb', openai: '#059669', gemini: '#d97706' };

export function ProviderChart({ data }: { data: { provider: string; count: number; pct: number }[] }) {
  return (
    <div className="flex items-center gap-6">
      <ResponsiveContainer width={160} height={160}>
        <PieChart>
          <Pie data={data} dataKey="count" innerRadius={45} outerRadius={70} paddingAngle={3}>
            {data.map((d) => (
              <Cell key={d.provider} fill={COLORS[d.provider as keyof typeof COLORS] ?? '#6b7280'} />
            ))}
          </Pie>
          <Tooltip formatter={(v: number, name: string, props: any) => [`${v} (${props.payload.pct}%)`, props.payload.provider]} contentStyle={{ fontSize: 11 }} />
        </PieChart>
      </ResponsiveContainer>
      <div className="space-y-2 text-xs">
        {data.map((d) => (
          <div key={d.provider} className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: COLORS[d.provider as keyof typeof COLORS] ?? '#6b7280' }} />
            <span className="text-neutral-600 capitalize">{d.provider}</span>
            <span className="text-neutral-400 ml-auto">{d.pct}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Requests bar chart
export function RequestsChart({ data }: { data: { hour: string; count: number }[] }) {
  const formatted = data.map((d) => ({ ...d, label: format(new Date(d.hour), 'HH:mm') }));
  return (
    <ResponsiveContainer width="100%" height={150}>
      <BarChart data={formatted} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#9ca3af' }} />
        <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} />
        <Tooltip formatter={(v: number) => [v, 'Requests']} contentStyle={{ fontSize: 11 }} />
        <Bar dataKey="count" fill="#dbeafe" radius={[2, 2, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

// Log table
const STATUS_CLASSES: Record<string, string> = {
  success: 'bg-green-50 text-green-700',
  error: 'bg-red-50 text-red-700',
  cancelled: 'bg-amber-50 text-amber-700',
};

export function LogTable({ logs }: { logs: InferenceLog[] }) {
  if (logs.length === 0) {
    return <p className="text-sm text-neutral-400 text-center py-6">No logs in this time range.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-neutral-100">
            {['Request ID', 'Provider', 'Model', 'Latency', 'Tokens', 'Status', 'Input preview', 'Time'].map((h) => (
              <th key={h} className="text-left py-2 px-2 text-[11px] font-medium text-neutral-400">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {logs.map((log) => (
            <tr key={log.id} className="border-b border-neutral-50 hover:bg-neutral-50 transition-colors">
              <td className="py-2.5 px-2 font-mono text-[10px] text-neutral-400">{log.requestId.slice(0, 12)}…</td>
              <td className="py-2.5 px-2 capitalize text-neutral-600">{log.provider}</td>
              <td className="py-2.5 px-2 text-neutral-500 max-w-[100px] truncate">{log.model}</td>
              <td className="py-2.5 px-2 text-neutral-600">{log.latencyMs ? `${log.latencyMs}ms` : '—'}</td>
              <td className="py-2.5 px-2 text-neutral-600">{log.totalTokens ?? '—'}</td>
              <td className="py-2.5 px-2">
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${STATUS_CLASSES[log.status] ?? ''}`}>
                  {log.status}
                </span>
              </td>
              <td className="py-2.5 px-2 max-w-[160px] truncate text-neutral-400">{log.inputPreview ?? '—'}</td>
              <td className="py-2.5 px-2 text-neutral-400">{format(new Date(log.createdAt), 'HH:mm:ss')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
