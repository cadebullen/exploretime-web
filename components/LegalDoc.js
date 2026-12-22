import { readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import PageShell from "@/components/PageShell";

// Renders one of the legal/*.md drafts as a page (server component). Handles
// the markdown they use: headings, paragraphs, lists, tables, **bold**,
// *italic* and [links](url). The <!-- note --> at the top is dropped.

function inline(text, key = "i") {
  const out = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m;
  let n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${n++}`;
    if (m[1]) out.push(<strong key={k}>{inline(m[1], k)}</strong>);
    else if (m[2]) out.push(<em key={k}>{inline(m[2], k)}</em>);
    else {
      const href = m[4];
      out.push(
        href.startsWith("/") ? (
          <Link key={k} href={href} className="font-semibold text-link">
            {m[3]}
          </Link>
        ) : (
          <a key={k} href={href} target={href.startsWith("mailto:") ? undefined : "_blank"} rel="noopener noreferrer" className="font-semibold text-link">
            {m[3]}
          </a>
        ),
      );
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cells = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());

function render(md) {
  const lines = md.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/);
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const k = `b${blocks.length}`;
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      const level = h[1].length;
      const cls = ["", "font-display text-[clamp(44px,6vw,64px)] font-extrabold leading-none", "mt-10 text-2xl font-bold", "mt-6 text-lg font-bold", "mt-4 font-bold"][level];
      const Tag = `h${level}`;
      blocks.push(<Tag key={k} className={cls}>{inline(h[2], k)}</Tag>);
      i++;
      continue;
    }
    if (line.trim().startsWith("|")) {
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(lines[i++]);
      const [head, , ...body] = rows;
      blocks.push(
        <div key={k} className="my-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-[15px]">
            <thead>
              <tr>
                {cells(head).map((c, j) => (
                  <th key={j} className="border-b-2 border-line px-3 py-2 font-bold">
                    {inline(c, `${k}h${j}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri}>
                  {cells(r).map((c, j) => (
                    <td key={j} className="border-b border-line px-3 py-2 align-top">
                      {inline(c, `${k}r${ri}c${j}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const bullet = /^\s*[-*]\s+/;
    const num = /^\s*\d+\.\s+/;
    if (bullet.test(line) || num.test(line)) {
      const ordered = num.test(line);
      const re = ordered ? num : bullet;
      const items = [];
      while (i < lines.length && re.test(lines[i])) {
        let text = lines[i++].replace(re, "");
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !bullet.test(lines[i]) && !num.test(lines[i])) text += ` ${lines[i++].trim()}`;
        items.push(text);
      }
      const List = ordered ? "ol" : "ul";
      blocks.push(
        <List key={k} className={`my-3 space-y-1.5 pl-6 ${ordered ? "list-decimal" : "list-disc"}`}>
          {items.map((t, j) => (
            <li key={j}>{inline(t, `${k}-${j}`)}</li>
          ))}
        </List>,
      );
      continue;
    }
    let text = line.trim();
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*[-*]\s|\s*\d+\.\s|\s*\|)/.test(lines[i])) text += ` ${lines[i++].trim()}`;
    blocks.push(
      <p key={k} className="my-3">
        {inline(text, k)}
      </p>,
    );
  }
  return blocks;
}

export default async function LegalDoc({ file }) {
  const md = await readFile(path.join(process.cwd(), "legal", file), "utf8");
  return (
    <PageShell width="max-w-[820px]">
      <article className="leading-relaxed">{render(md)}</article>
    </PageShell>
  );
}
