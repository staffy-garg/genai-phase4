// A very small formatter for model replies: code blocks, headings, lists, bold and
// inline code. It builds React elements (never raw HTML), so replies cannot inject scripts.

function inline(text) {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) => {
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
      return <code key={i} className="rounded bg-slate-100 px-1 py-0.5 text-[0.9em]">{part.slice(1, -1)}</code>;
    }
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    return part;
  });
}

function lines(block, key) {
  return block.split('\n').filter((line) => line.trim()).map((line, i) => {
    const id = `${key}-${i}`;
    const heading = line.match(/^#{1,6}\s+(.*)/);
    if (heading) return <p key={id} className="font-semibold">{inline(heading[1])}</p>;
    const item = line.match(/^(\s*)([-*•]|\d+\.)\s+(.*)/);
    if (item) {
      return (
        <p key={id} className="flex gap-2" style={{ paddingLeft: `${item[1].length * 0.4}rem` }}>
          <span className="text-slate-400">{/\d/.test(item[2]) ? item[2] : '•'}</span>
          <span>{inline(item[3])}</span>
        </p>
      );
    }
    return <p key={id}>{inline(line)}</p>;
  });
}

export default function Markdown({ text }) {
  // Odd-numbered parts are inside ``` fences.
  return (
    <div className="space-y-2 break-words">
      {text.split(/```/).map((part, i) =>
        i % 2 ? (
          <pre key={i} className="overflow-x-auto rounded-xl bg-slate-900 p-3 text-xs text-slate-100">
            <code>{part.replace(/^[\w+-]*\n/, '')}</code>
          </pre>
        ) : (
          lines(part, i)
        )
      )}
    </div>
  );
}
