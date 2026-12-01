import React from 'react';

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={`i-${keyIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

/**
 * Renderer Markdown aman berbasis React JSX (tanpa innerHTML) untuk artikel penyuluhan.
 */
export function SimpleMarkdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    if (listOrdered) {
      blocks.push(
        <ol key={`ol-${blockKey++}`} className="list-decimal pl-6 space-y-1.5 text-slate-700">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul key={`ul-${blockKey++}`} className="list-disc pl-6 space-y-1.5 text-slate-700">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
    }
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    if (line.startsWith('### ')) {
      flushList();
      blocks.push(
        <h4 key={`h4-${blockKey++}`} className="font-display font-bold text-base text-slate-900 pt-2">
          {renderInline(line.slice(4))}
        </h4>
      );
    } else if (line.startsWith('## ')) {
      flushList();
      blocks.push(
        <h3 key={`h3-${blockKey++}`} className="font-display font-bold text-lg text-slate-900 pt-2">
          {renderInline(line.slice(3))}
        </h3>
      );
    } else if (line.startsWith('# ')) {
      flushList();
      blocks.push(
        <h2 key={`h2-${blockKey++}`} className="font-display font-bold text-xl text-slate-900 pt-1">
          {renderInline(line.slice(2))}
        </h2>
      );
    } else if (line.startsWith('> ')) {
      flushList();
      blocks.push(
        <blockquote
          key={`bq-${blockKey++}`}
          className="rounded-xl border border-primary-200 bg-primary-50/60 px-4 py-3 text-sm text-primary-900"
        >
          {renderInline(line.slice(2))}
        </blockquote>
      );
    } else if (/^[-*]\s+/.test(line)) {
      if (listItems.length > 0 && listOrdered) flushList();
      listOrdered = false;
      listItems.push(line.replace(/^[-*]\s+/, ''));
    } else if (/^\d+\.\s+/.test(line)) {
      if (listItems.length > 0 && !listOrdered) flushList();
      listOrdered = true;
      listItems.push(line.replace(/^\d+\.\s+/, ''));
    } else {
      flushList();
      blocks.push(
        <p key={`p-${blockKey++}`} className="text-slate-700 leading-relaxed">
          {renderInline(line)}
        </p>
      );
    }
  }

  flushList();

  return <div className="space-y-3 text-base">{blocks}</div>;
}
