'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { MetricsCards, LatencyChart, ProviderChart, RequestsChart, LogTable } from './MetricsCards';
import Link from 'next/link';
import type { DashboardMetrics } from '@inferlog/shared';

const TIME_RANGES = [
  { label: 'Last hour', hours: 1 },
  { label: 'Last 24h', hours: 24 },
  { label: 'Last 7d', hours: 168 },
];

export function Dashboard() {
  const [providerFilter, setProviderFilter] = useState('');
  const [rangeHours, setRangeHours] = useState(24);

  const from = new Date(Date.now() - rangeHours * 3600 * 1000).toISOString();
  const { data, isLoading, error } = useQuery<DashboardMetrics>({
    queryKey: ['metrics', providerFilter, rangeHours],
    queryFn: () => api.getMetrics({ provider: providerFilter || undefined, from }),
    refetchInterval: 30000,
  });

  return (
    <div className="min-h-screen bg-neutral-50">
      {/* Header */}
      <div className="bg-white border-b border-neutral-200 px-6 py-4 flex items-center gap-4">
        <Link href="/" className="text-xs text-neutral-400 hover:text-neutral-700 transition-colors">← Chat</Link>
        <h1 className="text-base font-medium text-neutral-800">Inference Dashboard</h1>
        <div className="ml-auto flex items-center gap-2">
          {/* Provider filter */}
          <select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="text-xs border border-neutral-200 rounded-lg px-2.5 py-1.5 bg-white text-neutral-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="">All providers</option>
            <option value="anthropic">Anthropic</option>
            <option value="openai">OpenAI</option>
            <option value="gemini">Gemini</option>
          </select>
          {/* Time range */}
          <div className="flex rounded-lg border border-neutral-200 overflow-hidden">
            {TIME_RANGES.map((r) => (
              <button
                key={r.hours}
                onClick={() => setRangeHours(r.hours)}
                className={`text-xs px-3 py-1.5 transition-colors ${
                  rangeHours === r.hours ? 'bg-blue-600 text-white' : 'bg-white text-neutral-600 hover:bg-neutral-50'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="p-6 space-y-5 max-w-7xl mx-auto">
        {isLoading && (
          <div className="grid grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-20 bg-neutral-100 rounded-xl animate-pulse" />
            ))}
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
            Failed to load metrics. Is the backend running?
          </div>
        )}

        {data && (
          <>
            <MetricsCards metrics={data} />
            <div className="grid grid-cols-2 gap-5">
              <div className="bg-white rounded-xl border border-neutral-200 p-5">
                <p className="text-xs font-medium text-neutral-500 mb-4">Avg latency (ms) by hour</p>
                <LatencyChart data={data.latencyByHour} />
              </div>
              <div className="bg-white rounded-xl border border-neutral-200 p-5">
                <p className="text-xs font-medium text-neutral-500 mb-4">Provider distribution</p>
                <ProviderChart data={data.providerBreakdown} />
              </div>
            </div>
            <div className="bg-white rounded-xl border border-neutral-200 p-5">
              <p className="text-xs font-medium text-neutral-500 mb-4">Requests per hour</p>
              <RequestsChart data={data.requestsByHour} />
            </div>
            <div className="bg-white rounded-xl border border-neutral-200 p-5">
              <p className="text-xs font-medium text-neutral-500 mb-4">Recent inference logs</p>
              <LogTable logs={data.recentLogs} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
