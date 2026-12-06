import katex from 'katex';
import 'katex/dist/katex.min.css';

function inline(text) {
  return text.split(/(\\\([\s\S]*?\\\)|\$[^$\n]+\$|\*\*[^*]+\*\*|`[^`]+`)/g).map((part, index) => {
    if (part.startsWith('**')) return <strong key={index}>{inline(part.slice(2, -2))}</strong>;
    if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    if (part.startsWith('\\(') || part.startsWith('$')) {
      const math = part.startsWith('$') ? part.slice(1, -1) : part.slice(2, -2);
      return (
        <span
          key={index}
          dangerouslySetInnerHTML={{
            __html: katex.renderToString(math, {
              throwOnError: false,
              trust: false,
              strict: 'ignore',
              maxExpand: 200,
              maxSize: 10,
            }),
          }}
        />
      );
    }
    return part;
  });
}

export default function ChatResponse({ text }) {
  return text.split(/(\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|```[\s\S]*?```)/g).map((block, index) => {
    if (block.startsWith('```'))
      return (
        <pre key={index}>
          <code>{block.slice(3, -3).replace(/^\w*\n/, '')}</code>
        </pre>
      );
    if (block.startsWith('\\[') || block.startsWith('$$'))
      return (
        <div
          className="math-block"
          key={index}
          dangerouslySetInnerHTML={{
            __html: katex.renderToString(block.slice(2, -2), {
              displayMode: true,
              throwOnError: false,
              trust: false,
              strict: 'ignore',
              maxExpand: 200,
              maxSize: 10,
            }),
          }}
        />
      );
    return (
      <div key={index}>
        {block.split('\n').map((line, row) => {
          const heading = line.match(/^#{1,6}\s+(.*)/);
          return heading ? (
            <h3 key={row}>{inline(heading[1])}</h3>
          ) : (
            <p key={row}>{inline(line) || '\u00a0'}</p>
          );
        })}
      </div>
    );
  });
}
