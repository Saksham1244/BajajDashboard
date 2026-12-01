import React, { useState, useMemo, useEffect } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell
} from 'recharts';
import { Network, Layers, Package, Search } from 'lucide-react';
import StandardFilterBar from '../../components/StandardFilterBar';
import StatCard from '../../components/StatCard';
import { exportToXLSX } from '../../utils/exportExcel';
import useFilterOptions from '../../hooks/useFilterOptions';

const ALL_WIP_AND_KIT_STATUSES = [
  // Kitting / Pre-Line Statuses
  'Plan',
  'Kit Started',
  'Kit Inspected',
  'VR Engine on Main Line',
  // Active Assembly Line WIP Statuses
  'EIN Engine on Main Line',
  'OK Bypass',
  'Completed Engine',
  'FG Engine',
  'Engine Scrapped/dismantled',
  'Material Hold',
  'Material Hold cleared',
  'For Prod Rework',
  'Prod Rework OK',
  'Prod Hold',
  'Prod Hold Cleared',
  'Prod Rejected',
  'For IPQC rework',
  'IPQC Rework OK',
  'IPQC Hold',
  'IPQC Hold Cleared',
  'IPQC Rejected',
  'FQC Rework',
  'FG Rework OK',
  'FQC Hold',
  'FQC Hold Cleared',
  'FG Rejected'
];

// Distinct per-status color configuration shared across WIP summary chart and tables
const STATUS_COLOR_MAP = {
  'plan':                    { badge: 'bg-sky-50 text-sky-800 border-sky-300',         hex: '#38bdf8' },
  'kit started':             { badge: 'bg-indigo-100 text-indigo-800 border-indigo-300', hex: '#6366f1' },
  'kit inspected':           { badge: 'bg-teal-100 text-teal-800 border-teal-300',     hex: '#14b8a6' },
  'vr engine on main line':  { badge: 'bg-violet-100 text-violet-800 border-violet-300', hex: '#8b5cf6' },
  'ein engine on main line': { badge: 'bg-blue-100 text-blue-800 border-blue-300',     hex: '#2563eb' },
  'ok bypass':               { badge: 'bg-cyan-100 text-cyan-800 border-cyan-300',     hex: '#06b6d4' },
  'completed engine':        { badge: 'bg-emerald-100 text-emerald-800 border-emerald-300', hex: '#10b981' },
  'fg engine':               { badge: 'bg-green-100 text-green-900 border-green-400',  hex: '#16a34a' },
  'engine scrapped/dismantled': { badge: 'bg-red-100 text-red-900 border-red-400',     hex: '#dc2626' },
  'material hold':           { badge: 'bg-orange-100 text-orange-800 border-orange-300', hex: '#f97316' },
  'material hold cleared':   { badge: 'bg-lime-100 text-lime-800 border-lime-300',     hex: '#84cc16' },
  'for prod rework':         { badge: 'bg-amber-100 text-amber-800 border-amber-300',  hex: '#f59e0b' },
  'prod rework ok':          { badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', hex: '#34d399' },
  'prod hold':               { badge: 'bg-amber-200 text-amber-900 border-amber-400',  hex: '#ea580c' },
  'prod hold cleared':       { badge: 'bg-teal-50 text-teal-700 border-teal-200',      hex: '#2dd4bf' },
  'prod rejected':           { badge: 'bg-rose-100 text-rose-800 border-rose-300',     hex: '#f43f5e' },
  'for ipqc rework':         { badge: 'bg-yellow-100 text-yellow-800 border-yellow-300', hex: '#eab308' },
  'ipqc rework ok':          { badge: 'bg-green-50 text-green-700 border-green-200',   hex: '#4ade80' },
  'ipqc hold':               { badge: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300', hex: '#d946ef' },
  'ipqc hold cleared':       { badge: 'bg-cyan-50 text-cyan-700 border-cyan-200',      hex: '#22d3ee' },
  'ipqc rejected':           { badge: 'bg-pink-100 text-pink-800 border-pink-300',     hex: '#ec4899' },
  'fqc rework':              { badge: 'bg-purple-100 text-purple-800 border-purple-300', hex: '#a855f7' },
  'fg rework ok':            { badge: 'bg-sky-100 text-sky-700 border-sky-200',        hex: '#0ea5e9' },
  'fqc hold':                { badge: 'bg-rose-50 text-rose-700 border-rose-200',      hex: '#fb7185' },
  'fqc hold cleared':        { badge: 'bg-indigo-50 text-indigo-700 border-indigo-200', hex: '#818cf8' },
  'fg rejected':             { badge: 'bg-red-200 text-red-950 border-red-500',        hex: '#b91c1c' }
};

const getStatusStyle = (st) => {
  const key = String(st || '').trim().toLowerCase();
  if (STATUS_COLOR_MAP[key]) return STATUS_COLOR_MAP[key];
  if (key.includes('rework ok') || key.includes('cleared')) return { badge: 'bg-emerald-100 text-emerald-800 border-emerald-300', hex: '#10b981' };
  if (key.includes('rework')) return { badge: 'bg-amber-100 text-amber-800 border-amber-300', hex: '#f59e0b' };
  if (key.includes('hold')) return { badge: 'bg-orange-100 text-orange-800 border-orange-300', hex: '#f97316' };
  if (key.includes('reject') || key.includes('scrap') || key.includes('dismantled')) return { badge: 'bg-rose-100 text-rose-800 border-rose-300', hex: '#ef4444' };
  return { badge: 'bg-slate-100 text-slate-700 border-slate-300', hex: '#64748b' };
};

export default function EngineWIPStatusReport() {
  const filterOptions = useFilterOptions();

  const [activeLine, setActiveLine] = useState('All');
  const [activeModel, setActiveModel] = useState('All');
  const [activeSku, setActiveSku] = useState('All');
  const [engineSearch, setEngineSearch] = useState('');
  const [engineStatusFilter, setEngineStatusFilter] = useState('All');
  const [kitSearch, setKitSearch] = useState('');
  const [kitStatusFilter, setKitStatusFilter] = useState('All');

  const [dbData, setDbData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    const query = new URLSearchParams({
      line: activeLine || 'All',
      model: activeModel || 'All',
      sku: activeSku || 'All'
    });

    fetch(`/api/production/engine-wip?${query.toString()}`)
      .then(res => res.json())
      .then(data => {
        if (isMounted) {
          setDbData(data);
          setLoading(false);
        }
      })
      .catch(err => {
        console.error('Error fetching engine WIP data:', err);
        if (isMounted) setLoading(false);
      });

    return () => { isMounted = false; };
  }, [activeLine, activeModel, activeSku]);

  const wipSummary = useMemo(() => {
    const raw = dbData?.wipSummary || [];
    const countMap = {};
    raw.forEach(item => {
      countMap[item.name] = item.count;
    });
    return ALL_WIP_AND_KIT_STATUSES.map(name => ({
      name,
      count: countMap[name] !== undefined ? countMap[name] : 0,
      isKit: ['Plan', 'Kit Started', 'Kit Inspected', 'VR Engine on Main Line'].includes(name)
    }));
  }, [dbData]);

  const kpis = useMemo(() => {
    const raw = dbData?.kpis;
    if (!raw) {
      return {
        totalActiveWip: 0,
        plan: 0,
        started: 0,
        rejected: 0,
        completed: 0,
        reworkOk: 0,
        rework: 0,
        scrapped: 0,
        hold: 0
      };
    }

    // If updated backend fields exist, use them directly
    if (raw.rejected !== undefined && raw.reworkOk !== undefined) {
      return raw;
    }

    // Derive missing status buckets cleanly from wipSummary counts if port 5000 is running an earlier API build
    const countOf = (name) => wipSummary.find(s => s.name === name)?.count || 0;
    return {
      ...raw,
      plan: countOf('Plan'),
      started: countOf('Kit Started') + countOf('EIN Engine on Main Line'),
      rejected: countOf('Prod Rejected') + countOf('IPQC Rejected') + countOf('FG Rejected'),
      reworkOk: countOf('Prod Rework OK') + countOf('IPQC Rework OK') + countOf('FG Rework OK'),
      scrapped: countOf('Engine Scrapped/dismantled'),
      hold: countOf('Material Hold') + countOf('Prod Hold') + countOf('IPQC Hold') + countOf('FQC Hold')
    };
  }, [dbData, wipSummary]);

  const engineDetails = useMemo(() => {
    const EXCLUDED_FROM_ACTIVE_ENGINES = new Set([
      'Plan',
      'Kit Started',
      'Kit Inspected',
      'VR Engine on Main Line',
      'Completed Engine',
      'FG Engine',
      'Engine Scrapped/dismantled',
      'Prod Rejected',
      'IPQC Rejected',
      'FG Rejected'
    ]);
    return (dbData?.engineDetails || []).filter(
      r => r.engineNo && !EXCLUDED_FROM_ACTIVE_ENGINES.has(r.status)
    );
  }, [dbData]);

  const kittingDetails = useMemo(() => {
    const KIT_TABLE_STATUSES = new Set(['Kit Started', 'Kit Inspected', 'VR Engine on Main Line']);
    return (dbData?.kittingDetails || [])
      .filter(k => KIT_TABLE_STATUSES.has(k.status))
      .map(k => ({
        ...k,
        startTime: k.startTime || (k.prodDate ? `${k.prodDate}${k.inspectionTime ? ` ${k.inspectionTime}` : ''}` : '-')
      }));
  }, [dbData]);

  const engineStatusOptions = useMemo(() => {
    const unique = Array.from(new Set(engineDetails.map(r => r.status).filter(Boolean)));
    return ['All', ...unique];
  }, [engineDetails]);

  const kitStatusOptions = useMemo(() => {
    const unique = Array.from(new Set(kittingDetails.map(k => k.status).filter(Boolean)));
    return ['All', ...unique];
  }, [kittingDetails]);

  const filteredEngineDetails = useMemo(() => {
    const q = engineSearch.trim().toLowerCase();
    return engineDetails.filter(r => {
      if (engineStatusFilter !== 'All' && r.status !== engineStatusFilter) return false;
      if (!q) return true;
      return (
        String(r.engineNo || '').toLowerCase().includes(q) ||
        String(r.plan || '').toLowerCase().includes(q) ||
        String(r.sku || '').toLowerCase().includes(q) ||
        String(r.line || '').toLowerCase().includes(q) ||
        String(r.status || '').toLowerCase().includes(q)
      );
    });
  }, [engineDetails, engineSearch, engineStatusFilter]);

  const filteredKittingDetails = useMemo(() => {
    const q = kitSearch.trim().toLowerCase();
    return kittingDetails.filter(k => {
      if (kitStatusFilter !== 'All' && k.status !== kitStatusFilter) return false;
      if (!q) return true;
      return (
        String(k.kitId || '').toLowerCase().includes(q) ||
        String(k.plan || '').toLowerCase().includes(q) ||
        String(k.sku || '').toLowerCase().includes(q) ||
        String(k.line || '').toLowerCase().includes(q) ||
        String(k.status || '').toLowerCase().includes(q)
      );
    });
  }, [kittingDetails, kitSearch, kitStatusFilter]);

  // Excel Export
  const exportToExcel = () => {
    exportToXLSX('Engine_WIP_Status_Report.xlsx', [
      {
        name: 'WIP Status Summary',
        rows: [
          ['Status Category', 'Quantity'],
          ['Total Active WIP', kpis.totalActiveWip],
          ['Plan', kpis.plan],
          ['Started', kpis.started],
          ['Rejected', kpis.rejected ?? 0],
          ['Completed', kpis.completed],
          ['Rework OK', kpis.reworkOk ?? 0],
          ['Scrapped', kpis.scrapped],
          ['Hold', kpis.hold],
          [],
          ['Detailed WIP Status', 'Quantity'],
          ...wipSummary.map(item => [item.name, item.count])
        ]
      },
      {
        name: 'Active Engine WIP Details',
        rows: [
          ['EngineNo', 'Plan', 'SKU', 'Line', 'StartTime', 'Status', 'NotOkStation', 'ReEntryStation'],
          ...filteredEngineDetails.map(d => [
            d.engineNo,
            d.plan,
            d.sku,
            d.line,
            d.startTime,
            d.status,
            d.notOkStation && d.notOkStation !== 0 ? `ST-${d.notOkStation}` : '-',
            d.reEntryStation && d.reEntryStation !== 0 ? `ST-${d.reEntryStation}` : '-'
          ])
        ]
      },
      {
        name: 'Kitting Status Details',
        rows: [
          ['Plan', 'SKU', 'Line', 'KIT', 'StartTime', 'Status', 'NotOkStation', 'ReEntryStation'],
          ...filteredKittingDetails.map(k => [
            k.plan && k.plan !== 0 ? k.plan : '-',
            k.sku || '-',
            k.line || '-',
            k.kitId || '-',
            k.startTime || '-',
            k.status || '-',
            k.notOkStation && k.notOkStation !== 0 ? `ST-${k.notOkStation}` : (k.defectReason || '-'),
            k.reEntryStation && k.reEntryStation !== 0 ? `ST-${k.reEntryStation}` : '-'
          ])
        ]
      }
    ]);
  };

  const customFilters = [
    { type: 'dropdown', label: 'Line',  options: filterOptions.lines,  value: activeLine,  onChange: setActiveLine },
    { type: 'dropdown', label: 'Model', options: filterOptions.models, value: activeModel, onChange: setActiveModel },
    { type: 'dropdown', label: 'SKU',   options: filterOptions.skus,   value: activeSku,   onChange: setActiveSku }
  ];

  return (
    <div className="pb-6 max-w-[1600px] mx-auto px-1 flex flex-col gap-3.5 h-full">
      {/* Section 1: Filter Bar (Line, Model, SKU, Live Shift, Excel, PDF) */}
      <StandardFilterBar
        title="Engine WIP Status Report"
        icon={Network}
        onExcelClick={exportToExcel}
        onPrintClick={() => window.print()}
        filters={customFilters}
      />

      <div className="flex-1 flex flex-col gap-3.5">
        {/* Section 2: Important Status KPI Cards + Total Active WIP */}
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
          <StatCard title="Total Active WIP" value={kpis.totalActiveWip} color="purple" sub="Active Floor WIP" />
          <StatCard title="Plan" value={kpis.plan} color="blue" sub="Planned Queue" />
          <StatCard title="Started" value={kpis.started} color="indigo" sub="Kit + EIN Started" />
          <StatCard title="Rejected" value={kpis.rejected ?? 0} color="rose" sub="Prod / IPQC / FG" />
          <StatCard title="Completed" value={kpis.completed} color="green" sub="Completed / FG" />
          <StatCard title="Rework OK" value={kpis.reworkOk ?? 0} color="amber" sub={`${kpis.rework ?? 0} In Rework`} />
          <StatCard title="Scrapped" value={kpis.scrapped} color="red" sub="Dismantled" />
          <StatCard title="Hold" value={kpis.hold} color="orange" sub="Mat / Prod / QA" />
        </div>

        {/* Section 3: WIP Summary (All Statuses) */}
        <div className="card p-4">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-sm font-bold text-brand-dark flex items-center gap-2">
                <Layers className="w-4 h-4 text-purple-600" />
                WIP Summary
              </h3>
              <p className="text-[11px] text-slate-400">All WIP & pre-line kitting statuses summed by active filters</p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 text-slate-700">
              {loading ? 'Loading...' : `Total Active WIP: ${kpis.totalActiveWip} Units`}
            </span>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-slate-500 flex-wrap pb-1">
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-teal-500"></span> Pre-Line Kitting (Plan, Kit Started, Kit Inspected, VR)
            </span>
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span> Main Line Assembly
            </span>
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> Completed / Rework OK / Cleared
            </span>
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span> In Rework
            </span>
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-500"></span> On Hold
            </span>
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span> Rejected / Scrapped
            </span>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[1200px] h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={wipSummary} margin={{ top: 15, right: 15, left: 10, bottom: 75 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 9, fill: '#475569' }}
                    angle={-40}
                    textAnchor="end"
                    stroke="#94a3b8"
                    interval={0}
                    height={85}
                  />
                  <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" allowDecimals={false} />
                  <Tooltip
                    formatter={(val, name, item) => [`${val} Units`, item?.payload?.isKit ? 'Kit Count' : 'Engine Count']}
                    contentStyle={{ borderRadius: '8px', fontSize: '11px' }}
                  />
                  <Bar dataKey="count" name="Quantity" radius={[4, 4, 0, 0]} minPointSize={2}>
                    {wipSummary.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={getStatusStyle(entry.name).hex} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Section 4A: Active Engine WIP Details (Engines with EngineNo) */}
        <div className="card p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 flex-wrap gap-2">
            <div>
              <h3 className="text-sm font-bold text-brand-dark flex items-center gap-2">
                <Layers className="w-4 h-4 text-purple-600" />
                Active Engine WIP Details
                <span className="text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded-full">
                  {filteredEngineDetails.length}
                </span>
              </h3>
              <p className="text-[11px] text-slate-400">
                Real-time active WIP engines with assigned Engine No (distinct color per status)
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Status:</label>
                <select
                  value={engineStatusFilter}
                  onChange={(e) => setEngineStatusFilter(e.target.value)}
                  className="text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-[#0369a1]"
                >
                  {engineStatusOptions.map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={engineSearch}
                  onChange={(e) => setEngineSearch(e.target.value)}
                  placeholder="Search EngineNo, Plan, SKU..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#0369a1]"
                />
              </div>
            </div>
          </div>

          <div className="overflow-auto max-h-[380px] border border-slate-100 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr className="border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10.5px]">
                  <th className="py-2 px-2 whitespace-nowrap">EngineNo</th>
                  <th className="py-2 px-2 whitespace-nowrap">Plan</th>
                  <th className="py-2 px-2 whitespace-nowrap">SKU</th>
                  <th className="py-2 px-2 whitespace-nowrap">Line</th>
                  <th className="py-2 px-2 whitespace-nowrap">StartTime</th>
                  <th className="py-2 px-2 whitespace-nowrap text-center">Status</th>
                  <th className="py-2 px-2 whitespace-nowrap text-center">NotOkStation</th>
                  <th className="py-2 px-2 whitespace-nowrap text-center">ReEntryStation</th>
                </tr>
              </thead>
              <tbody>
                {filteredEngineDetails.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400 text-sm">
                      No active WIP engines for the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredEngineDetails.map((row, idx) => (
                    <tr key={`${row.engineNo}-${idx}`} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                      <td className="py-2 px-2 font-mono font-bold text-slate-900 whitespace-nowrap">{row.engineNo}</td>
                      <td className="py-2 px-2 font-semibold text-slate-700 whitespace-nowrap">#{row.plan}</td>
                      <td className="py-2 px-2 text-slate-600 whitespace-nowrap">{row.sku}</td>
                      <td className="py-2 px-2 font-medium whitespace-nowrap">{row.line}</td>
                      <td className="py-2 px-2 text-slate-500 whitespace-nowrap">{row.startTime}</td>
                      <td className="py-2 px-2 text-center whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold border ${getStatusStyle(row.status).badge}`}>
                          {row.status}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-center text-slate-600 font-mono">
                        {row.notOkStation && row.notOkStation !== 0 ? `ST-${row.notOkStation}` : '-'}
                      </td>
                      <td className="py-2 px-2 text-center text-slate-600 font-mono">
                        {row.reEntryStation && row.reEntryStation !== 0 ? `ST-${row.reEntryStation}` : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 4B: Kitting Status Details (Kit Started, Kit Inspected, VR Engine on Main Line — no EngineNo yet) */}
        <div className="card p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 flex-wrap gap-2">
            <div>
              <h3 className="text-sm font-bold text-brand-dark flex items-center gap-2">
                <Package className="w-4 h-4 text-teal-600" />
                Kitting Status Details
                <span className="text-xs font-bold bg-teal-50 text-teal-700 border border-teal-200 px-2 py-0.5 rounded-full">
                  {filteredKittingDetails.length}
                </span>
              </h3>
              <p className="text-[11px] text-slate-400">
                Pre-engine stages tracked by Kit ID (Kit Started, Kit Inspected, VR Engine on Main Line)
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Status:</label>
                <select
                  value={kitStatusFilter}
                  onChange={(e) => setKitStatusFilter(e.target.value)}
                  className="text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-[#0369a1]"
                >
                  {kitStatusOptions.map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={kitSearch}
                  onChange={(e) => setKitSearch(e.target.value)}
                  placeholder="Search KIT, Plan, SKU..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#0369a1]"
                />
              </div>
            </div>
          </div>

          <div className="overflow-auto max-h-[380px] border border-slate-100 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr className="border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10.5px]">
                  <th className="py-2 px-2 whitespace-nowrap">Plan</th>
                  <th className="py-2 px-2 whitespace-nowrap">SKU</th>
                  <th className="py-2 px-2 whitespace-nowrap">Line</th>
                  <th className="py-2 px-2 whitespace-nowrap">KIT</th>
                  <th className="py-2 px-2 whitespace-nowrap">StartTime</th>
                  <th className="py-2 px-2 whitespace-nowrap text-center">Status</th>
                  <th className="py-2 px-2 whitespace-nowrap text-center">NotOkStation</th>
                  <th className="py-2 px-2 whitespace-nowrap text-center">ReEntryStation</th>
                </tr>
              </thead>
              <tbody>
                {filteredKittingDetails.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400 text-sm">
                      No kitting records found for the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredKittingDetails.map((k, idx) => (
                    <tr key={`${k.kitId}-${idx}`} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                      <td className="py-2 px-2 font-semibold text-slate-700 whitespace-nowrap">
                        {k.plan && k.plan !== 0 ? `#${k.plan}` : '-'}
                      </td>
                      <td className="py-2 px-2 text-slate-600 whitespace-nowrap">{k.sku || '-'}</td>
                      <td className="py-2 px-2 font-medium whitespace-nowrap">{k.line || '-'}</td>
                      <td className="py-2 px-2 font-mono font-bold text-brand-dark whitespace-nowrap">{k.kitId || '-'}</td>
                      <td className="py-2 px-2 text-slate-500 whitespace-nowrap">{k.startTime || '-'}</td>
                      <td className="py-2 px-2 text-center whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold border ${getStatusStyle(k.status).badge}`}>
                          {k.status}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-center text-slate-600 font-mono">
                        {k.notOkStation && k.notOkStation !== 0 ? `ST-${k.notOkStation}` : (k.defectReason || '-')}
                      </td>
                      <td className="py-2 px-2 text-center text-slate-600 font-mono">
                        {k.reEntryStation && k.reEntryStation !== 0 ? `ST-${k.reEntryStation}` : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
