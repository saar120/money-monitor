import { marked, type MarkedToken, type Token, type Tokens } from 'marked';
import { memo, type ReactNode } from 'react';
function cells(row: Tokens.TableCell[], header = false) {
  const Cell = header ? 'th' : 'td';
  return row.map((cell, index) => (
    <Cell
      key={index}
      className="whitespace-nowrap border-b border-line px-3 py-2 tabular-nums"
      style={{ textAlign: cell.align || 'start' }}
    >
      {parts(cell.tokens)}
    </Cell>
  ));
}
function parts(tokens: Token[]): ReactNode {
  return tokens.map((token, index) => <Block key={index} token={token as MarkedToken} />);
}
const Block = memo(
  function Block({ token }: { token: MarkedToken }): ReactNode {
    switch (token.type) {
      case 'paragraph':
        return <p>{parts(token.tokens)}</p>;
      case 'text':
        return token.tokens ? parts(token.tokens) : token.text;
      case 'escape':
        return token.text;
      case 'heading':
        return (
          <div role="heading" aria-level={token.depth} className="mt-4 font-semibold">
            {parts(token.tokens)}
          </div>
        );
      case 'strong':
        return <strong>{parts(token.tokens)}</strong>;
      case 'em':
        return <em>{parts(token.tokens)}</em>;
      case 'del':
        return <del>{parts(token.tokens)}</del>;
      case 'br':
        return <br />;
      case 'hr':
        return <hr className="border-line" />;
      case 'blockquote':
        return (
          <blockquote className="border-s-2 border-line ps-3">{parts(token.tokens)}</blockquote>
        );
      case 'code':
        return (
          <pre className="overflow-x-auto rounded-item bg-fill p-3">
            <code>{token.text}</code>
          </pre>
        );
      case 'codespan':
        return <code className="rounded-small bg-fill px-1">{token.text}</code>;
      case 'link':
        return /^https?:\/\//i.test(token.href) ? (
          <a className="underline" target="_blank" rel="noopener noreferrer" href={token.href}>
            {parts(token.tokens)}
          </a>
        ) : (
          parts(token.tokens)
        );
      case 'list':
        return token.ordered ? (
          <ol start={token.start || 1} className="list-decimal ps-6">
            {parts(token.items)}
          </ol>
        ) : (
          <ul className="list-disc ps-6">{parts(token.items)}</ul>
        );
      case 'list_item':
        return <li>{parts(token.tokens)}</li>;
      case 'table':
        return (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-[13px]">
              <thead className="text-muted">
                <tr>{cells(token.header, true)}</tr>
              </thead>
              <tbody>
                {token.rows.map((row, index) => (
                  <tr key={index} className="hover:bg-hover">
                    {cells(row)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      default:
        return null;
    }
  },
  (before, after) =>
    before.token.type === after.token.type &&
    before.token.raw === after.token.raw &&
    JSON.stringify(before.token) === JSON.stringify(after.token),
);

export function Markdown({ text }: { text: string }) {
  return <>{parts(marked.lexer(text, { gfm: true, breaks: true }))}</>;
}
