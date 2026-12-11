/**
 * Minimal, safe Markdown → HTML renderer.
 *
 * Security model: every piece of source text is HTML-escaped before any
 * markup is emitted, and only a fixed whitelist of tags/attributes is
 * produced. Link URLs are scheme-checked. There is no path for raw HTML or
 * script injection — the output is safe for dangerouslySetInnerHTML.
 */

const ESCAPES: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
};

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/** Only http(s), mailto and relative URLs survive. */
export function safeUrl(url: string): string | null {
  const u = url.trim();
  if (!u) return null;
  // scheme-relative "//host" is fine (inherits https on this site)
  if (/^(\/|#|\.)/.test(u)) return u;
  const m = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(u);
  if (!m) return u; // bare relative path
  const scheme = m[1].toLowerCase();
  return scheme === "http" || scheme === "https" || scheme === "mailto" ? u : null;
}

function inline(src: string): string {
  // Extract code spans, images and links first so their generated markup is
  // never touched by the HTML escaper or the bold/italic passes.
  const codes: string[] = [];
  let s = src.replace(/`([^`\n]+)`/g, (_m, c) => {
    codes.push(`<code>${esc(c)}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });

  const imgs: string[] = [];
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_m, alt, url) => {
    const u = safeUrl(url);
    if (!u) return _m; // leave raw — the global escaper handles it
    imgs.push(`<img src="${esc(u)}" alt="${esc(alt)}" loading="lazy">`);
    return `\u0001${imgs.length - 1}\u0001`;
  });

  const links: string[] = [];
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_m, text, url, title) => {
    const u = safeUrl(url);
    if (!u) return text; // leave raw — the global escaper handles it
    const t = title ? ` title="${esc(title)}"` : "";
    links.push(`<a href="${esc(u)}"${t} target="_blank" rel="noopener noreferrer">${esc(text)}</a>`);
    return `\u0002${links.length - 1}\u0002`;
  });

  s = esc(s);

  // Bold then italic (after escaping — markers survive esc() untouched).
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*\w])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  s = s.replace(/(^|[^_\w])_([^_\n]+)_/g, "$1<em>$2</em>");

  // Restore extracted markup.
  s = s.replace(/\u0000(\d+)\u0000/g, (_m, i) => codes[+i]);
  s = s.replace(/\u0001(\d+)\u0001/g, (_m, i) => imgs[+i]);
  s = s.replace(/\u0002(\d+)\u0002/g, (_m, i) => links[+i]);
  return s;
}

function isTableSep(line: string): boolean {
  return /^\|?[\s:|-]+\|?$/.test(line.trim()) && line.includes("-");
}

function splitRow(line: string): string[] {
  let l = line.trim();
  if (l.startsWith("|")) l = l.slice(1);
  if (l.endsWith("|")) l = l.slice(0, -1);
  return l.split("|").map((c) => c.trim());
}

export function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;

  const flushList = (tag: "ul" | "ol", items: string[]) => {
    if (!items.length) return;
    out.push(`<${tag}>${items.map((li) => `<li>${inline(li)}</li>`).join("")}</${tag}>`);
  };

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (/^```/.test(line.trim())) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) { buf.push(lines[i]); i++; }
      i++; // closing fence (or EOF)
      out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`);
      continue;
    }

    // Table: header line, separator line, then rows
    if (line.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      const cell = (tag: string, c: string) => `<${tag}>${inline(c)}</${tag}>`;
      out.push(
        `<table><thead><tr>${head.map((c) => cell("th", c)).join("")}</tr></thead>` +
        `<tbody>${rows.map((r) => `<tr>${r.map((c) => cell("td", c)).join("")}</tr>`).join("")}</tbody></table>`
      );
      continue;
    }

    // Heading
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const lvl = h[1].length;
      out.push(`<h${lvl}>${inline(h[2].trim())}</h${lvl}>`);
      i++;
      continue;
    }

    // Horizontal rule
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push("<hr>");
      i++;
      continue;
    }

    // Blockquote (consecutive > lines)
    if (/^\s*>/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      out.push(`<blockquote>${buf.map((l) => `<p>${inline(l)}</p>`).join("")}</blockquote>`);
      continue;
    }

    // Lists (ul / ol), consecutive
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const tag = ordered ? "ol" : "ul";
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, ""));
        i++;
      }
      flushList(tag as "ul" | "ol", items);
      continue;
    }

    // Paragraph: consecutive non-blank, non-special lines
    if (line.trim()) {
      const buf: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^```/.test(lines[i].trim()) &&
        !/^#{1,6}\s/.test(lines[i]) &&
        !/^\s*>/.test(lines[i]) &&
        !/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) &&
        !/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(lines[i]) &&
        !(lines[i].includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1]))
      ) {
        buf.push(lines[i]);
        i++;
      }
      out.push(`<p>${buf.map(inline).join("<br>")}</p>`);
      continue;
    }

    i++; // blank line
  }

  return out.join("\n");
}

/** Wrap rendered HTML in a full document for .html export. */
export function htmlDocument(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
body{font-family:system-ui,-apple-system,sans-serif;max-width:720px;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#302b27}
h1,h2,h3{line-height:1.25}code{background:#f0e6d6;padding:.1em .35em;border-radius:4px;font-size:.9em}
pre{background:#f5ebdd;padding:1rem;border-radius:8px;overflow:auto}pre code{background:none;padding:0}
blockquote{border-left:3px solid #c75a3a;margin:1rem 0;padding:.2rem 1rem;color:#6b6259;background:#fff9f0;border-radius:0 8px 8px 0}
table{border-collapse:collapse;width:100%;margin:1rem 0}th,td{border:1px solid #d8c9b4;padding:.4rem .7rem;text-align:left}th{background:#f5ebdd}
a{color:#b85432}
img{max-width:100%}
</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}
