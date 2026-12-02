import React, { useState, useEffect, useCallback } from 'react';
import {
  GitBranch,
  SearchX,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ShieldCheck,
  Package
} from 'lucide-react';
import StandardFilterBar from '../../components/StandardFilterBar';
import { exportToXLSX } from '../../utils/exportExcel';

const DEFAULT_ENGINES = [
  'ENG2611001',
  'ENG2611002',
  'ENG2611003',
  'ENG20261113001',
  'ENG20261113002',
  'ENG20261114001'
];

function getStatusBadgeClass(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'ok' || s.includes('complete') || s.includes('fg') || s.includes('rework ok') || s.includes('cleared')) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (s === 'nok' || s.includes('scrap') || s.includes('reject') || s.includes('not ok')) {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  if (s.includes('hold') || s.includes('rework') || s.includes('bypass')) {
    return 'bg-amber-50 text-amber-700 border-amber-200';
  }
  return 'bg-sky-50 text-sky-700 border-sky-200';
}

export default function GenealogyReport() {
  const [searchInput, setSearchInput] = useState('ENG2611001');
  const [searchUID, setSearchUID] = useState('ENG2611001');
  const [dbData, setDbData] = useState(null);
  const [availableEngines, setAvailableEngines] = useState(DEFAULT_ENGINES);
  const [loading, setLoading] = useState(true);
  const [expandedRowIds, setExpandedRowIds] = useState(new Set());

  const fetchGenealogy = useCallback(async (uid) => {
    const trimmed = (uid || '').trim();
    if (!trimmed) {
      setDbData(null);
      setExpandedRowIds(new Set());
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`/api/trace/genealogy?uid=${encodeURIComponent(trimmed)}`);
      if (res.ok) {
        const data = await res.json();
        setDbData(data);
        if (Array.isArray(data?.availableEngines) && data.availableEngines.length > 0) {
          setAvailableEngines(data.availableEngines);
        }
        const rows = Array.isArray(data?.table) ? data.table : [];
        const firstWithParts = rows.find(r => Array.isArray(r.parts) && r.parts.length > 0) || rows[0];
        setExpandedRowIds(firstWithParts ? new Set([firstWithParts.id]) : new Set());
      }
    } catch (err) {
      console.error('Error fetching genealogy:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGenealogy(searchUID);
  }, [searchUID, fetchGenealogy]);

  // Debounce free-text typing while keeping instant chip/button search
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === searchUID.trim()) return undefined;
    const timer = setTimeout(() => {
      setSearchUID(trimmed);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, searchUID]);

  const tableData = dbData?.table || [];
  const hasRecords = tableData.length > 0;

  const selectEngine = (eng) => {
    setSearchInput(eng);
    setSearchUID(eng);
  };

  const toggleExpand = (rowId) => {
    setExpandedRowIds(prev => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  };

  const expandAll = () => {
    setExpandedRowIds(new Set(tableData.map(r => r.id)));
  };

  const collapseAll = () => {
    setExpandedRowIds(new Set());
  };

  const handleExportExcel = () => {
    if (!hasRecords) return;

    const traceRows = [
      ['EngineNo', 'Plan', 'SKU', 'Line', 'Station', 'Status', 'User', 'TimeStamp'],
      ...tableData.map(r => [
        r.engineNo,
        r.plan,
        r.sku,
        r.line,
        r.station,
        r.status,
        r.user,
        r.timestamp
      ])
    ];

    const partRows = [];
    tableData.forEach(r => {
      (r.parts || []).forEach(p => {
        partRows.push([
          r.engineNo,
          r.plan,
          p.part,
          p.batchId || '-',
          p.consumedAt,
          p.qtyConsumed
        ]);
      });
    });

    const sheets = [{ name: 'Geneology Report', rows: traceRows }];
    if (partRows.length > 0) {
      sheets.push({
        name: 'Part Consumption',
        rows: [['EngineNo', 'Plan', 'Part', 'Batch ID', 'Consumed At', 'Qty Consumed'], ...partRows]
      });
    }

    exportToXLSX(`Genealogy_${searchUID || 'Report'}.xlsx`, sheets);
  };

  return (
    <div className="pb-4 max-w-[1600px] mx-auto px-1 flex flex-col gap-3 h-full">
      {/* SECTION 1: Header Bar (Engine UID filter + Live Shift + Excel + PDF) */}
      <StandardFilterBar
        title="Genealogy Report"
        icon={GitBranch}
        onExcelClick={handleExportExcel}
        onPrintClick={() => window.print()}
        filters={[
          {
            type: 'search',
            label: 'Engine UID',
            value: searchInput,
            onChange: (val) => {
              setSearchInput(val);
              if (!val.trim()) setSearchUID('');
            },
            onSearch: (val) => setSearchUID((val || '').trim()),
            placeholder: 'Enter Engine UID (e.g. ENG2611001)...'
          }
        ]}
        extraActions={hasRecords ? (
          <div className="flex items-center gap-1.5 mr-1">
            <button
              type="button"
              onClick={expandAll}
              className="px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded transition-colors whitespace-nowrap"
            >
              Expand All
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded transition-colors whitespace-nowrap"
            >
              Collapse All
            </button>
            <button
              type="button"
              onClick={() => fetchGenealogy(searchUID)}
              disabled={loading}
              className="p-1.5 text-slate-500 hover:text-slate-800 rounded hover:bg-slate-100 transition-colors"
              title="Refresh Data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        ) : null}
      />

      {/* SECTION 2: Tracked Engines Banner & Quick Selectors */}
      <div className="bg-white rounded-lg p-3 px-4 border border-slate-200 shadow-sm flex flex-col gap-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-xs">
            <ShieldCheck className="w-4 h-4 text-[#0369a1]" />
            <span className="font-bold text-slate-600 uppercase tracking-wider">Tracked Engines:</span>
            <span className="font-mono font-bold text-[#0369a1] bg-sky-50 border border-sky-200 px-2.5 py-0.5 rounded">
              {searchUID || 'Select Engine UID'}
            </span>
          </div>
          {hasRecords && (
            <span className="text-[11px] font-semibold text-slate-500">
              {tableData.length} {tableData.length === 1 ? 'Trace Record' : 'Trace Records'}
            </span>
          )}
        </div>

        {availableEngines.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-100">
            {availableEngines.map(eng => {
              const isSelected = searchUID.toLowerCase() === eng.toLowerCase();
              return (
                <button
                  key={eng}
                  type="button"
                  onClick={() => selectEngine(eng)}
                  className={`text-xs px-2.5 py-1 rounded-md font-mono transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#0369a1] text-white font-bold shadow-xs ring-2 ring-sky-200'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border border-slate-200'
                  }`}
                >
                  {eng}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 3: Expandable Genealogy & Part Consumption Table */}
      <div className="flex-1 flex flex-col">
        {!searchUID.trim() ? (
          <div className="flex-1 flex flex-col items-center justify-center bg-white rounded-xl shadow-sm border border-slate-200 p-12 text-center">
            <GitBranch className="w-12 h-12 text-slate-300 mb-3" />
            <h3 className="text-base font-bold text-slate-700">Select or Enter Engine UID</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md">
              Choose a tracked engine above or enter an Engine UID to view genealogy details and consumed parts.
            </p>
          </div>
        ) : loading ? (
          <div className="flex-1 flex items-center justify-center bg-white rounded-xl shadow-sm border border-slate-200 p-12 text-slate-400 text-sm font-bold animate-pulse">
            Loading engine genealogy...
          </div>
        ) : !hasRecords ? (
          <div className="flex-1 flex flex-col items-center justify-center bg-white rounded-xl shadow-sm border border-slate-200 p-12 text-center">
            <SearchX className="w-12 h-12 text-rose-400 mb-3" />
            <h3 className="text-base font-bold text-slate-800">No Data Available</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md">
              No genealogy or part consumption history found for <span className="font-semibold text-slate-800">"{searchUID}"</span>.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#fed7aa]/45 border-b border-orange-200 text-slate-800 font-black">
                  <tr>
                    <th className="p-2.5 w-24 text-center">Expand</th>
                    <th className="p-2.5">EngineNo</th>
                    <th className="p-2.5">Plan</th>
                    <th className="p-2.5">SKU</th>
                    <th className="p-2.5">Line</th>
                    <th className="p-2.5">Station</th>
                    <th className="p-2.5 text-center">Status</th>
                    <th className="p-2.5">User</th>
                    <th className="p-2.5">TimeStamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {tableData.map(row => {
                    const isExpanded = expandedRowIds.has(row.id);
                    const parts = Array.isArray(row.parts) ? row.parts : [];

                    return (
                      <React.Fragment key={row.id}>
                        <tr
                          onClick={() => toggleExpand(row.id)}
                          className={`cursor-pointer transition-colors ${
                            isExpanded ? 'bg-orange-50/40' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="p-2.5 text-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpand(row.id);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-orange-200 bg-white hover:bg-orange-50 text-[11px] font-bold text-slate-700 transition-colors"
                              aria-expanded={isExpanded}
                            >
                              {isExpanded ? <ChevronUp className="w-3.5 h-3.5 text-orange-600" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-500" />}
                              <span>{isExpanded ? 'Hide' : 'Expand'}</span>
                            </button>
                          </td>
                          <td className="p-2.5 font-mono font-bold text-[#0369a1] whitespace-nowrap">
                            {row.engineNo}
                          </td>
                          <td className="p-2.5 font-mono font-semibold text-slate-800 whitespace-nowrap">
                            {row.plan}
                          </td>
                          <td className="p-2.5 font-mono font-semibold text-slate-700 whitespace-nowrap">
                            {row.sku}
                          </td>
                          <td className="p-2.5 font-semibold text-slate-800 whitespace-nowrap">
                            {row.line}
                          </td>
                          <td className="p-2.5 text-slate-700 font-medium">
                            {row.station}
                          </td>
                          <td className="p-2.5 text-center whitespace-nowrap">
                            <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadgeClass(row.status)}`}>
                              {row.status}
                            </span>
                          </td>
                          <td className="p-2.5 font-medium text-slate-700 whitespace-nowrap">
                            {row.user}
                          </td>
                          <td className="p-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {row.timestamp}
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={9} className="p-3 pl-10 border-b border-slate-200">
                              <div className="rounded-lg border border-orange-200/80 overflow-hidden bg-white shadow-2xs">
                                <div className="bg-[#fed7aa]/25 px-3 py-1.5 border-b border-orange-200/80 flex items-center justify-between">
                                  <span className="text-[11px] font-black text-slate-800 flex items-center gap-1.5">
                                    <Package className="w-3.5 h-3.5 text-orange-600" />
                                    <span>Consumed Parts Details</span>
                                  </span>
                                  <span className="text-[11px] font-semibold text-slate-500">
                                    {parts.length} {parts.length === 1 ? 'Part' : 'Parts'}
                                  </span>
                                </div>

                                {parts.length > 0 ? (
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs border-collapse">
                                      <thead className="bg-[#fed7aa]/35 border-b border-orange-200 text-slate-700 font-bold">
                                        <tr>
                                          <th className="p-2">Part</th>
                                          <th className="p-2">Consumed At</th>
                                          <th className="p-2 text-right w-36">Qty Consumed</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {parts.map((part, pIdx) => (
                                          <tr key={part.id || pIdx} className="hover:bg-slate-50/60">
                                            <td className="p-2 font-medium text-slate-800">
                                              <div className="flex items-center gap-2 flex-wrap">
                                                <span className="font-mono font-bold text-[#0369a1] bg-sky-50 px-1.5 py-0.5 rounded border border-sky-200 text-[11px]">
                                                  {part.partId}
                                                </span>
                                                {part.partName && part.partName !== part.partId && (
                                                  <span>{part.partName}</span>
                                                )}
                                                {part.batchId && part.batchId !== '-' && (
                                                  <span className="text-[10.5px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                                                    Batch: {part.batchId}
                                                  </span>
                                                )}
                                              </div>
                                            </td>
                                            <td className="p-2 text-slate-600 font-medium">
                                              {part.consumedAt}
                                            </td>
                                            <td className="p-2 text-right font-black text-slate-900 font-mono">
                                              {part.qtyConsumed}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                ) : (
                                  <div className="px-4 py-3 text-xs text-slate-400 italic">
                                    No part consumption records logged for this engine trace.
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
