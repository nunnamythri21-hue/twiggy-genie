import React, { useState } from 'react';
import { Check, Copy, Plug, X } from 'lucide-react';
import { getStoredToken } from '../api';

export const McpModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [copied, setCopied] = useState<string | null>(null);
  const origin = window.location.origin;
  const token = getStoredToken() || '<YOUR_BEARER_TOKEN>';

  const copy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 1800);
  };

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          type: 'http',
          url: `${origin}/mcp`,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );

  const curlEval = `curl -X POST ${origin}/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-xl rounded-2xl bg-white shadow-2xl border border-slate-100 p-6 max-h-[90vh] overflow-y-auto">
        <button onClick={onClose} className="absolute right-4 top-4 text-slate-400 hover:text-slate-700">
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
            <Plug className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Connect over Remote MCP</h2>
            <p className="text-xs text-slate-500">Streamable HTTP endpoint: <code>{origin}/mcp</code></p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-slate-700">1. Mint a fresh test token (evaluator contract)</span>
              <button
                onClick={() => copy('curl', curlEval)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-twiggy-600 hover:underline"
              >
                {copied === 'curl' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'curl' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="rounded-xl bg-slate-900 text-emerald-300 p-3 text-[11px] font-mono overflow-x-auto">{curlEval}</pre>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-slate-700">2. Cursor / MCP Inspector / Claude config</span>
              <button
                onClick={() => copy('cfg', claudeConfig)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-twiggy-600 hover:underline"
              >
                {copied === 'cfg' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'cfg' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="rounded-xl bg-slate-900 text-sky-200 p-3 text-[11px] font-mono overflow-x-auto max-h-56">{claudeConfig}</pre>
          </div>

          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
            <strong>Exposed MCP tools:</strong> <code>search_restaurants</code>, <code>get_menu</code>, <code>add_to_cart</code>, <code>view_cart</code>, <code>preview_order</code>, <code>place_order</code>, <code>track_order</code>, <code>cancel_order</code>, <code>update_cart_item</code>, <code>clear_cart</code>.
          </div>
        </div>
      </div>
    </div>
  );
};
