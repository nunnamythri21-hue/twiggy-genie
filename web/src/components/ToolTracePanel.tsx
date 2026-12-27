import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, ShieldAlert, Wrench } from 'lucide-react';
import type { ToolTrace } from '../types';

export const ToolTracePanel: React.FC<{ traces: ToolTrace[] }> = ({ traces }) => {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  if (!traces || traces.length === 0) return null;

  return (
    <div className="mt-2.5 space-y-1">
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
        <Wrench className="w-3 h-3" />
        MCP Tool Trace ({traces.length})
      </div>
      <div className="flex flex-wrap gap-1.5">
        {traces.map((t, i) => {
          const isExpanded = openIdx === i;
          return (
            <div key={`${t.tool}-${i}`} className="w-full">
              <button
                type="button"
                onClick={() => setOpenIdx(isExpanded ? null : i)}
                className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs border transition ${
                  t.ok
                    ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                    : 'bg-red-50 border-red-200 hover:bg-red-100 text-red-700'
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  {t.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5 text-red-500 shrink-0" />
                  )}
                  <code className="font-semibold text-[11px] shrink-0">{t.tool}</code>
                  <span className="truncate text-[11px] opacity-80">{t.result_summary}</span>
                </span>
                <span className="flex items-center gap-1 shrink-0 text-[10px] opacity-60">
                  {t.duration_ms}ms
                  {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                </span>
              </button>
              {isExpanded && (
                <div className="mt-1 rounded-lg bg-slate-900 text-slate-100 p-2.5 text-[11px] font-mono overflow-x-auto">
                  <div className="text-slate-400 text-[10px] mb-1">Arguments:</div>
                  <pre className="whitespace-pre-wrap">{JSON.stringify(t.args, null, 2)}</pre>
                  {t.error_code && (
                    <div className="mt-1.5 text-red-300">Guardrail code: {t.error_code}</div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
