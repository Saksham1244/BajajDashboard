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
import { Cpu, Layers, Network, Search } from 'lucide-react';
import StandardFilterBar from '../../components/StandardFilterBar';
import StatCard from '../../components/StatCard';
import { exportToXLSX } from '../../utils/exportExcel';
import useFilterOptions from '../../hooks/useFilterOptions';

const SA_STATUS_COLOR_MAP = {
  'plan':                   { badge: 'bg-sky-50 text-sky-800 border-sky-300',           hex: '#38bdf8' },
  'sub assembly started':   { badge: 'bg-indigo-100 text-indigo-800 border-indigo-300',  hex: '#6366f1' },
  'ok bypass':              { badge: 'bg-cyan-100 text-cyan-800 border-cyan-300',        hex: '#06b6d4' },
  'completed sub assembly': { badge: 'bg-emerald-100 text-emerald-800 border-emerald-300', hex: '#10b981' },
  'rework ok':              { badge: 'bg-teal-100 text-teal-800 border-teal-300',        hex: '#14b8a6' },
  'rejected':               { badge: 'bg-rose-100 text-rose-800 border-rose-300',        hex: '#f43f5e' },
  'scrap':                  { badge: 'bg-red-100 text-red-900 border-red-400',           hex: '#dc2626' },
  'material hold':          { badge: 'bg-orange-100 text-orange-800 border-orange-300',  hex: '#f97316' },
  'material hold cleared':  { badge: 'bg-lime-100 text-lime-800 border-lime-300',        hex: '#84cc16' },
  'for prod rework':        { badge: 'bg-amber-100 text-amber-800 border-amber-300',     hex: '#f59e0b' },
  'prod hold':              { badge: 'bg-amber-200 text-amber-900 border-amber-400',     hex: '#ea580c' },
  'prod hold cleared':      { badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', hex: '#34d399' },
  'for ipqc rework':        { badge: 'bg-yellow-100 text-yellow-800 border-yellow-300',  hex: '#eab308' },
  'ipqc hold':              { badge: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300', hex: '#d946ef' },
  'ipqc hold cleared':      { badge: 'bg-cyan-50 text-cyan-700 border-cyan-200',         hex: '#22d3ee' },
  'fqc rework':             { badge: 'bg-purple-100 text-purple-800 border-purple-300',  hex: '#a855f7' },
  'fqc hold':               { badge: 'bg-rose-50 text-rose-700 border-rose-200',         hex: '#fb7185' },
  'fqc hold cleared':       { badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',   hex: '#818cf8' }
};

const getSaStatusStyle = (st) => {
  const key = String(st || '').trim().toLowerCase();
  if (SA_STATUS_COLOR_MAP[key]) return SA_STATUS_COLOR_MAP[key];
  if (key.includes('completed') || key.includes('ok') || key.includes('cleared')) return { badge: 'bg-emerald-100 text-emerald-800 border-emerald-300', hex: '#10b981' };
  if (key.includes('rework')) return { badge: 'bg-amber-100 text-amber-800 border-amber-300', hex: '#f59e0b' };
  if (key.includes('hold')) return { badge: 'bg-orange-100 text-orange-800 border-orange-300', hex: '#f97316' };
  if (key.includes('reject') || key.includes('scrap')) return { badge: 'bg-rose-100 text-rose-800 border-rose-300', hex: '#ef4444' };
  return { badge: 'bg-slate-100 text-slate-700 border-slate-300', hex: '#64748b' };
};

export default function SAWIPStatusReport() {
  const filterOptions = useFilterOptions();

  const [activeLine, setActiveLine] = useState('All');
  const [subAssemblyLine, setSubAssemblyLine] = useState('All');
  const [activeModel, setActiveModel] = useState('All');
  const [activeSku, setActiveSku] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [saSearch, setSaSearch] = useState('');

  const [dbData, setDbData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    const query = new URLSearchParams({
      line: activeLine || 'All',
      subAssemblyLine: subAssemblyLine || 'All',
      model: activeModel || 'All',
      sku: activeSku || 'All'
    });

    fetch(`/api/production/sa-wip?${query.toString()}`)
      .then(res => res.json())
      .then(data => {
        if (isMounted) {
          setDbData(data);
          setLoading(false);
        }
      })
      .catch(err => {
        console.error('Error fetching SA WIP data:', err);
        if (isMounted) setLoading(false);
      });

    return () => { isMounted = false; };
  }, [activeLine, subAssemblyLine, activeModel, activeSku]);

  const kpis = dbData?.kpis || {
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

  const wipSummary = useMemo(() => dbData?.wipSummary || [], [dbData]);
  const saDetails = useMemo(() => dbData?.saDetails || [], [dbData]);

  const statusOptions = useMemo(() => {
    const unique = Array.from(new Set(saDetails.map(r => r.status).filter(Boolean)));
    return ['All', ...unique];
  }, [saDetails]);

  const filteredSaDetails = useMemo(() => {
    const q = saSearch.trim().toLowerCase();
    return saDetails.filter(row => {
      if (statusFilter !== 'All' && row.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(row.subAssemblyLine || '').toLowerCase().includes(q) ||
        String(row.vrSaNo || '').toLowerCase().includes(q) ||
        String(row.plan || '').toLowerCase().includes(q) ||
        String(row.sku || '').toLowerCase().includes(q) ||
        String(row.line || '').toLowerCase().includes(q) ||
        String(row.status || '').toLowerCase().includes(q)
      );
    });
  }, [saDetails, statusFilter, saSearch]);

  // Excel Export
  const exportToExcel = () => {
    exportToXLSX('SA_WIP_Status_Report.xlsx', [
      {
        name: 'WIP Status Summary',
        rows: [
          ['Status Metric', 'Quantity'],
          ['Sub-Assembly Line', subAssemblyLine],
          ['Total Active WIP', kpis.totalActiveWip],
          ['Plan', kpis.plan ?? 0],
          ['Started', kpis.started],
          ['Rejected', kpis.rejected ?? 0],
          ['Completed', kpis.completed],
          ['Rework OK', kpis.reworkOk ?? 0],
          ['Scrapped', kpis.scrapped],
          ['Hold', kpis.hold],
          [],
          ['SA WIP Breakdown Status', 'Quantity'],
          ...wipSummary.map(s => [s.name, s.count])
        ]
      },
      {
        name: 'SA WIP Details',
        rows: [
          ['SubAssemblyLine', 'VR SA No', 'Plan', 'SKU', 'Line', 'StartTime', 'Status', 'NotOkStation', 'ReEntryStation'],
          ...filteredSaDetails.map(d => [
            d.subAssemblyLine,
            d.vrSaNo,
            d.plan,
            d.sku,
            d.line,
            d.startTime,
            d.status,
            d.notOkStation && d.notOkStation !== 0 ? `ST-${d.notOkStation}` : '-',
            d.reEntryStation && d.reEntryStation !== 0 ? `ST-${d.reEntryStation}` : '-'
          ])
        ]
      }
    ]);
  };

  const subLines = useMemo(() => {
    const src = (dbData?.subAssemblyLines && dbData.subAssemblyLines.length > 0)
      ? dbData.subAssemblyLines
      : filterOptions.subAssemblyLines;
    return ['All', ...(src || []).filter(s => s && s.toLowerCase() !== 'all')];
  }, [dbData?.subAssemblyLines, filterOptions.subAssemblyLines]);

  const customFilters = [
    { type: 'dropdown', label: 'Line',            options: filterOptions.lines, value: activeLine,        onChange: setActiveLine },
    { type: 'dropdown', label: 'SubAssemblyLine', options: subLines,            value: subAssemblyLine,   onChange: setSubAssemblyLine },
    { type: 'dropdown', label: 'Model',           options: filterOptions.models,value: activeModel,       onChange: setActiveModel },
    { type: 'dropdown', label: 'SKU',             options: filterOptions.skus,  value: activeSku,         onChange: setActiveSku }
  ];

  return (
    <div className="pb-6 max-w-[1600px] mx-auto px-1 flex flex-col gap-3.5 h-full">
      {/* Section 1: Filter Bar */}
      <StandardFilterBar
        title="SA WIP Status Report"
        icon={Cpu}
        onExcelClick={exportToExcel}
        onPrintClick={() => window.print()}
        filters={customFilters}
      />

      <div className="flex-1 flex flex-col gap-3.5">
        {/* Section 2: Important Status Cards + Total Active WIP */}
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
          <StatCard title="Total Active WIP" value={kpis.totalActiveWip} color="purple" sub={`${subAssemblyLine} WIP`} />
          <StatCard title="Plan" value={kpis.plan ?? 0} color="blue" sub="Planned Queue" />
          <StatCard title="Started" value={kpis.started} color="indigo" sub="SA Started" />
          <StatCard title="Rejected" value={kpis.rejected ?? 0} color="rose" sub="Prod / IPQC / FG" />
          <StatCard title="Completed" value={kpis.completed} color="green" sub="Completed SA" />
          <StatCard title="Rework OK" value={kpis.reworkOk ?? 0} color="amber" sub={`${kpis.rework ?? 0} In Rework`} />
          <StatCard title="Scrapped" value={kpis.scrapped} color="red" sub="Defective Scrap" />
          <StatCard title="Hold" value={kpis.hold} color="orange" sub="Mat / Prod / QA" />
        </div>

        {/* Section 3: SA WIP Breakdown Summary (All Statuses) */}
        <div className="card p-4">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-sm font-bold text-brand-dark flex items-center gap-2">
                <Layers className="w-4 h-4 text-purple-600" />
                Sub-Assembly WIP Breakdown Summary — {subAssemblyLine}
              </h3>
              <p className="text-[11px] text-slate-400">
                All SA statuses summed by active filters (Started, Completed, Rejected, Rework OK, Scrap, Holds & Reworks)
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 text-slate-700">
              {loading ? 'Loading...' : `Active WIP: ${kpis.totalActiveWip} Units`}
            </span>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[880px] h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={wipSummary} margin={{ top: 15, right: 15, left: -10, bottom: 55 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10, fill: '#475569' }}
                    angle={-28}
                    textAnchor="end"
                    stroke="#94a3b8"
                    interval={0}
                    height={65}
                  />
                  <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" allowDecimals={false} />
                  <Tooltip formatter={(val) => [`${val} Units`, 'Quantity']} contentStyle={{ borderRadius: '8px', fontSize: '11px' }} />
                  <Bar dataKey="count" name="Sub-Assembly Units" radius={[4, 4, 0, 0]} minPointSize={2}>
                    {wipSummary.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={getSaStatusStyle(entry.name).hex} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Section 4: Sub-Assembly WIP Tracking Details */}
        <div className="card p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 flex-wrap gap-2">
            <div>
              <h3 className="text-sm font-bold text-brand-dark flex items-center gap-2">
                <Network className="w-4 h-4 text-purple-600" />
                Sub-Assembly WIP Tracking Details
                <span className="text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded-full">
                  {filteredSaDetails.length}
                </span>
              </h3>
              <p className="text-[11px] text-slate-400">
                Detailed serial-level view for {subAssemblyLine} (VR SA No prior to engine marriage)
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Status:</label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-[#0369a1]"
                >
                  {statusOptions.map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={saSearch}
                  onChange={(e) => setSaSearch(e.target.value)}
                  placeholder="Search VR SA No, Plan, SKU..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#0369a1]"
                />
              </div>
            </div>
          </div>

          <div className="overflow-auto max-h-[420px] border border-slate-100 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr className="border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10.5px]">
                  <th className="py-2 px-2 whitespace-nowrap">SubAssemblyLine</th>
                  <th className="py-2 px-2 whitespace-nowrap">VR SA No</th>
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
                {filteredSaDetails.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400 text-sm">
                      No active WIP units found for selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredSaDetails.map((row, idx) => (
                    <tr key={`${row.vrSaNo}-${idx}`} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                      <td className="py-2 px-2 font-semibold text-sky-800 whitespace-nowrap">{row.subAssemblyLine}</td>
                      <td className="py-2 px-2 font-mono font-bold text-slate-900 whitespace-nowrap">{row.vrSaNo}</td>
                      <td className="py-2 px-2 font-semibold text-slate-700 whitespace-nowrap">#{row.plan}</td>
                      <td className="py-2 px-2 text-slate-600 whitespace-nowrap">{row.sku}</td>
                      <td className="py-2 px-2 font-medium whitespace-nowrap">{row.line}</td>
                      <td className="py-2 px-2 text-slate-500 whitespace-nowrap">{row.startTime}</td>
                      <td className="py-2 px-2 text-center whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold border ${getSaStatusStyle(row.status).badge}`}>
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
      </div>
    </div>
  );
}
