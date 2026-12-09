import { useMemo, useState } from 'react';
import { Terminal, Copy, Check, ShieldCheck } from 'lucide-react';
import { PI_TOOL_RECIPE_MD } from '../data/fixtures';

interface RecipeBlock {
  type: 'heading' | 'list' | 'code' | 'paragraph';
  lang?: string;
  content: string;
}

function parseMarkdownSafely(md: string): RecipeBlock[] {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const blocks: RecipeBlock[] = [];
  let inCode = false;
  let codeLang = '';
  let codeLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith('```')) {
      if (!inCode) {
        inCode = true;
        codeLang = line.slice(3).trim() || 'text';
        codeLines = [];
      } else {
        blocks.push({ type: 'code', lang: codeLang, content: codeLines.join('\n') });
        inCode = false;
        codeLang = '';
        codeLines = [];
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      blocks.push({ type: 'heading', content: trimmed.replace(/^#+\s*/, '') });
    } else if (trimmed.startsWith('- ')) {
      blocks.push({ type: 'list', content: trimmed.slice(2) });
    } else if (/^\s{2,}/.test(line) && blocks.length > 0 && blocks[blocks.length - 1]?.type === 'list') {
      const prev = blocks[blocks.length - 1];
      if (prev) {
        prev.content = `${prev.content} ${trimmed}`;
      }
    } else {
      blocks.push({ type: 'paragraph', content: trimmed });
    }
  }
  return blocks;
}

export function RecipeViewer() {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const blocks = useMemo(() => parseMarkdownSafely(PI_TOOL_RECIPE_MD), []);
  const codeBlocks = useMemo(() => blocks.filter((b) => b.type === 'code'), [blocks]);
  const guarantees = useMemo(() => blocks.filter((b) => b.type === 'list'), [blocks]);

  const handleCopy = (text: string, idx: number) => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedIdx(idx);
    window.setTimeout(() => setCopiedIdx(null), 1600);
  };

  return (
    <section
      id="cli-recipe"
      className="rounded-xl border border-slate-200 bg-white shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-slate-700" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Thin Host-Neutral CLI Wrapper Recipe
            </h2>
            <p className="text-xs text-slate-500">
              Source: <code className="font-mono text-slate-700">examples/pi_tool_recipe.md</code> — standalone CLI + JSON schema, keeping native grep/read enabled
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
          <ShieldCheck className="h-3.5 w-3.5" />
          No global install · Read-only CLI
        </span>
      </div>

      <div className="grid grid-cols-1 gap-5 p-5 lg:grid-cols-12">
        {/* Left: Safety & CLI commands */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              Pinned Runtime &amp; Safety Guarantees
            </h3>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
              {guarantees.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                  <span>{item.content.replace(/\*\*/g, '')}</span>
                </li>
              ))}
            </ul>
          </div>

          {codeBlocks.slice(0, 2).map((blk, idx) => (
            <div key={idx} className="overflow-hidden rounded-lg border border-slate-200">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100/80 px-3 py-1.5 text-[11px] font-medium text-slate-700">
                <span>
                  {idx === 0
                    ? 'Direct CLI Invocation (Offline Fixture Mode)'
                    : 'Optional Live Mode (Lanius API — Opt-In Only)'}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(blk.content, idx)}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-600 hover:text-slate-900"
                >
                  {copiedIdx === idx ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
              </div>
              <pre className="overflow-x-auto bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                {blk.content}
              </pre>
            </div>
          ))}
        </div>

        {/* Right: JSON Tool Schema */}
        <div className="lg:col-span-5">
          {codeBlocks[2] && (
            <div className="flex h-full flex-col overflow-hidden rounded-lg border border-slate-200">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100/80 px-3 py-1.5 text-[11px] font-medium text-slate-700">
                <span>Minimal Host Tool Schema (JSON)</span>
                <button
                  type="button"
                  onClick={() => handleCopy(codeBlocks[2]?.content ?? '', 2)}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-600 hover:text-slate-900"
                >
                  {copiedIdx === 2 ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
              </div>
              <pre className="flex-1 overflow-x-auto bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-emerald-200">
                {codeBlocks[2].content}
              </pre>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
