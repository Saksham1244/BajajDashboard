import React, { useState, useMemo, useEffect } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  ComposedChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell
} from 'recharts';
import { Cpu, TrendingUp, Activity, Layers } from 'lucide-react';
import StandardFilterBar from '../../components/StandardFilterBar';
import StatCard from '../../components/StatCard';
import { exportToXLSX } from '../../utils/exportExcel';
import useReportFilters from '../../hooks/useReportFilters';
import useFilterOptions from '../../hooks/useFilterOptions';

export default function SAProductionReport() {
  const { period, shift, startDate, endDate, getBaseFilters } = useReportFilters();
  const filterOptions = useFilterOptions();

  const [activeLine, setActiveLine] = useState('All');
  const [subAssemblyLine, setSubAssemblyLine] = useState('Kitting Assembly');
  const [activeModel, setActiveModel] = useState('All');
  const [activeSku, setActiveSku] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const [dbData, setDbData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    const query = new URLSearchParams({
      period: period || 'Shift',
      shift: shift || 'Shift 1',
      startDate: startDate || '',
      endDate: endDate || '',
      line: activeLine || 'All',
      subAssemblyLine: subAssemblyLine || 'Kitting Assembly',
      model: activeModel || 'All',
      sku: activeSku || 'All'
    });

    fetch(`/api/production/sa-production?${query.toString()}`)
      .then(res => res.json())
      .then(data => {
        if (isMounted) {
          setDbData(data);
          setLoading(false);
        }
      })
      .catch(err => {
        console.error('Error fetching SA production data:', err);
        if (isMounted) setLoading(false);
      });

    return () => { isMounted = false; };
  }, [period, shift, startDate, endDate, activeLine, subAssemblyLine, activeModel, activeSku]);

  const kpis = dbData?.kpis || {
    totalPlan: 0,
    totalProd: 0,
    straightTotal: 0,
    reworkTotal: 0,
    shortfall: 0,
    wip: 0,
    ftrRate: 100
  };

  const tableData = useMemo(() => dbData?.table || [], [dbData]);
  const planVsActualData = useMemo(() => dbData?.planVsActual || [], [dbData]);
  const wipSummaryData = useMemo(() => dbData?.wipSummary || [], [dbData]);

  const statusOptions = useMemo(() => {
    const unique = Array.from(new Set(tableData.map(r => r.status).filter(Boolean)));
    return ['All', ...unique];
  }, [tableData]);

  const filteredTableData = useMemo(() => {
    if (statusFilter === 'All') return tableData;
    return tableData.filter(r => r.status === statusFilter);
  }, [tableData, statusFilter]);

  // Excel Export
  const exportToExcel = () => {
    exportToXLSX('SA_Production_Report.xlsx', [
      {
        name: 'KPI Summary',
        rows: [
          ['Metric', 'Value'],
          ['Sub-Assembly Line', subAssemblyLine],
          ['Total Plan Qty', kpis.totalPlan],
          ['Total Actual Produced', kpis.totalProd],
          ['Straight Pass (FTR)', kpis.straightTotal],
          ['Reworked Pass', kpis.reworkTotal],
          ['FTR Yield %', `${kpis.ftrRate}%`],
          ['Shortfall / Gap', kpis.shortfall],
          ['Active WIP', kpis.wip]
        ]
      },
      {
        name: 'Sub-Assembly Execution',
        rows: [
          ['Plan ID', 'Line', 'SubAssemblyLine', 'Model Family', 'Model', 'SKU', 'Plan Qty', 'Actual Qty', 'Date', 'Shift', 'WIP', 'Straight Pass (FTR)', 'Rework Pass', 'Status'],
          ...filteredTableData.map(d => [
            d.planId,
            d.line,
            d.subAssemblyLine,
            d.modelFamily,
            d.model,
            d.sku,
            d.planQty,
            d.actualQty,
            d.prodDate,
            d.shift,
            d.wip,
            d.straightPass,
            d.reworkPass,
            d.status
          ])
        ]
      },
      {
        name: 'SA WIP Summary',
        rows: [
          ['Status', 'Quantity'],
          ...wipSummaryData.map(d => [d.status, d.count])
        ]
      }
    ]);
  };

  // No 'All' option in SubAssemblyLine dropdown per SA Production remark
  const subLines = useMemo(() => {
    const src = (dbData?.subAssemblyLines && dbData.subAssemblyLines.length > 0)
      ? dbData.subAssemblyLines
      : filterOptions.subAssemblyLines;
    return (src || ['Kitting Assembly']).filter(s => s && s.toLowerCase() !== 'all');
  }, [dbData?.subAssemblyLines, filterOptions.subAssemblyLines]);

  const customFilters = [
    { type: 'dropdown', label: 'Line',            options: filterOptions.lines, value: activeLine,        onChange: setActiveLine },
    { type: 'dropdown', label: 'SubAssemblyLine', options: subLines,            value: subAssemblyLine,   onChange: setSubAssemblyLine },
    { type: 'dropdown', label: 'Model',           options: filterOptions.models,value: activeModel,       onChange: setActiveModel },
    { type: 'dropdown', label: 'SKU',             options: filterOptions.skus,  value: activeSku,         onChange: setActiveSku }
  ];

  return (
    <div className="pb-4 max-w-[1600px] mx-auto px-1 flex flex-col gap-3 h-full">
      {/* Section 1: Standard Filter Bar */}
      <StandardFilterBar
        title="SA Production Report"
        icon={Cpu}
        period={period}
        onExcelClick={exportToExcel}
        onPrintClick={() => window.print()}
        filters={[...getBaseFilters(), ...customFilters]}
      />

      <div className="flex-1 flex flex-col gap-3">
        {/* Section 2: Executive KPI Stat Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <StatCard title="Total Plan Qty" value={kpis.totalPlan} sub="Target Schedule" color="blue" />
          <StatCard title="Total Actual Produced" value={kpis.totalProd} sub="Sub-Assembly Units" color="indigo" />
          <StatCard 
            title="Straight Pass (FTR)" 
            value={kpis.straightTotal} 
            trend={`${kpis.ftrRate}%`} 
            trendLabel="FTR Yield" 
            sub="First Time Right" 
            color="green" 
          />
          <StatCard 
            title="Reworked Pass" 
            value={kpis.reworkTotal} 
            trend={kpis.totalProd > 0 ? `${((kpis.reworkTotal / kpis.totalProd) * 100).toFixed(1)}%` : '0%'} 
            trendLabel="Rework Rate" 
            sub="Fixed & Cleared" 
            color="amber" 
          />
          <StatCard title="Shortfall / Gap" value={kpis.shortfall} sub="Remaining Gap" color="red" />
          <StatCard title="Active WIP" value={kpis.wip} sub="In-Process Sub-Assy" color="purple" />
        </div>

        {/* Section 3: Sub-Assembly Execution Table (Placed above charts per wireframe) */}
        <div className="card p-4">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <h3 className="text-sm font-bold text-brand-dark flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-600" />
              Production Plan Execution Details — {subAssemblyLine}
            </h3>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Status:</label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-[#0369a1]"
                >
                  {statusOptions.map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <span className="text-xs text-slate-400 font-medium">
                Showing {filteredTableData.length} plan allocations
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-y border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-2.5 px-3 whitespace-nowrap">Plan ID</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Line</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">SubAssemblyLine</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Model Family</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Model</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">SKU</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Plan Qty</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Actual Qty</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Shift</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">WIP</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Straight Pass</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Rework Pass</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredTableData.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="py-8 text-center text-slate-400 text-sm">
                      No sub-assembly execution data available.
                    </td>
                  </tr>
                ) : (
                  filteredTableData.map((row, idx) => (
                    <tr 
                      key={row.planId || idx} 
                      className={`border-b border-slate-100 hover:bg-slate-50/80 transition-colors ${row.status === 'Running' ? 'bg-sky-50/40 font-medium' : ''}`}
                    >
                      <td className="py-2.5 px-3 font-semibold text-brand-dark">#{row.planId}</td>
                      <td className="py-2.5 px-3">{row.line}</td>
                      <td className="py-2.5 px-3 font-medium text-sky-700">{row.subAssemblyLine}</td>
                      <td className="py-2.5 px-3 text-slate-500">{row.modelFamily}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-800">{row.model}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">{row.sku}</td>
                      <td className="py-2.5 px-3 text-right font-semibold">{row.planQty}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-sky-700">{row.actualQty}</td>
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{row.prodDate}</td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{row.shift}</td>
                      <td className="py-2.5 px-3 text-right font-medium text-purple-700">{row.wip}</td>
                      <td className="py-2.5 px-3 text-right font-medium text-emerald-700">{row.straightPass}</td>
                      <td className="py-2.5 px-3 text-right font-medium text-amber-700">{row.reworkPass}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          row.status === 'Completed' ? 'bg-emerald-100 text-emerald-800' :
                          row.status === 'Running'   ? 'bg-sky-100 text-sky-800 border border-sky-300' :
                          'bg-slate-100 text-slate-600'
                        }`}>
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 4: Charts Row (Plan vs Actual & Straight Pass vs Reworked Distribution) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {/* Plan vs Actual Production Chart */}
          <div className="card p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-sm font-bold text-brand-dark flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-sky-600" />
                  Plan vs Actual Production — {subAssemblyLine}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {period === 'Shift' || period === 'Day' ? 'Hourly-wise distribution' : period === 'Week' ? 'Day-wise distribution' : 'Period distribution'}
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 text-slate-700">
                {kpis.totalProd} / {kpis.totalPlan} Units
              </span>
            </div>

            <div className="h-[210px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={planVsActualData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="time" tick={{ fontSize: 10 }} stroke="#64748b" />
                  <YAxis tick={{ fontSize: 10 }} stroke="#64748b" />
                  <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '11px' }} />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }} />
                  <Bar dataKey="plan" name="Planned" fill="#94a3b8" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="actual" name="Actual Produced" fill="#0284c7" radius={[3, 3, 0, 0]} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Straight Pass vs Reworked Distribution Chart */}
          <div className="card p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-sm font-bold text-brand-dark flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-600" />
                  Straight Pass vs Reworked Distribution
                </h3>
                <p className="text-[11px] text-slate-400">Status Genealogy distribution for {subAssemblyLine}</p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                {kpis.ftrRate}% FTR
              </span>
            </div>

            <div className="h-[210px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={planVsActualData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="time" tick={{ fontSize: 10 }} stroke="#64748b" />
                  <YAxis tick={{ fontSize: 10 }} stroke="#64748b" />
                  <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '11px' }} />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }} />
                  <Bar dataKey="straight" name="Straight Pass (FTR)" fill="#10b981" stackId="a" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="rework" name="Rework Pass" fill="#f59e0b" stackId="a" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Section 5: Sub-Assembly WIP Summary Bar Chart */}
        <div className="card p-4">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-sm font-bold text-brand-dark flex items-center gap-2">
                <Layers className="w-4 h-4 text-purple-600" />
                Sub-Assembly WIP Summary
              </h3>
              <p className="text-[11px] text-slate-400">
                Unfiltered plant SA WIP counts: Sub Assembly Started, Completed Sub Assembly, Rejected, Prod Hold, IPQC Hold
              </p>
            </div>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">
              All SA Lines (Unfiltered)
            </span>
          </div>

          <div className="h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={wipSummaryData} margin={{ top: 15, right: 15, left: -15, bottom: 15 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="status" tick={{ fontSize: 10 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 10 }} stroke="#64748b" allowDecimals={false} />
                <Tooltip formatter={(v) => [`${v} Units`, 'Quantity']} contentStyle={{ borderRadius: '8px', fontSize: '11px' }} />
                <Bar dataKey="count" name="Sub-Assembly Units" radius={[4, 4, 0, 0]} minPointSize={2}>
                  {wipSummaryData.map((entry, idx) => {
                    const s = String(entry.status || '').toLowerCase();
                    let fill = '#6366f1';
                    if (s.includes('completed')) fill = '#10b981';
                    else if (s.includes('rejected')) fill = '#ef4444';
                    else if (s.includes('prod hold')) fill = '#f97316';
                    else if (s.includes('ipqc hold')) fill = '#d946ef';
                    return <Cell key={`cell-${idx}`} fill={fill} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
