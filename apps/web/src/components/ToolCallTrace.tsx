'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, ShieldAlert, Wrench, CheckCircle2 } from 'lucide-react';

interface ToolInvocation {
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  state: string;
  result?: unknown;
}

export function ToolCallTrace({ invocations }: { invocations: ToolInvocation[] }) {
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});

  if (!invocations || invocations.length === 0) return null;

  const toggle = (id: string) =>
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="mb-2 flex flex-col gap-1.5">
      {invocations.map((inv) => {
        const resultObj =
          inv.result && typeof inv.result === 'object'
            ? (inv.result as Record<string, unknown>)
            : null;
        const isBlocked = Boolean(resultObj?.isError || resultObj?.code);
        const isOpen = Boolean(openIds[inv.toolCallId]);

        return (
          <div
            key={inv.toolCallId}
            className={`rounded-lg border text-xs ${
              isBlocked
                ? 'border-red-200 bg-red-50 text-red-900'
                : 'border-stone-200 bg-stone-50 text-stone-700'
            }`}
          >
            <button
              type="button"
              onClick={() => toggle(inv.toolCallId)}
              className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left font-medium"
            >
              <span className="flex items-center gap-1.5">
                {isBlocked ? (
                  <ShieldAlert className="h-3.5 w-3.5 text-red-600" />
                ) : inv.state === 'result' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Wrench className="h-3.5 w-3.5 animate-pulse text-brand-600" />
                )}
                <span className="font-mono">{inv.toolName}</span>
                {isBlocked && resultObj?.code ? (
                  <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                    {String(resultObj.code)}
                  </span>
                ) : inv.state === 'result' ? (
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                    OK
                  </span>
                ) : (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                    running
                  </span>
                )}
              </span>
              {isOpen ? (
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 opacity-60" />
              )}
            </button>

            {isOpen && (
              <div className="space-y-1.5 border-t border-stone-200/80 px-2.5 py-2 font-mono text-[11px]">
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-stone-400">
                    Arguments
                  </div>
                  <pre className="mt-0.5 max-h-28 overflow-auto whitespace-pre-wrap break-all rounded bg-white p-1.5">
                    {JSON.stringify(inv.args ?? {}, null, 2)}
                  </pre>
                </div>
                {inv.state === 'result' && (
                  <div>
                    <div className="text-[10px] uppercase tracking-wide text-stone-400">
                      Result
                    </div>
                    <pre className="mt-0.5 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-white p-1.5">
                      {JSON.stringify(inv.result ?? null, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
