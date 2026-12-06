/**
 * Minimal, dependency-free Markdown renderer for the playground.
 *
 * Intentionally small: it escapes all HTML first (so model output can never
 * inject markup), then supports the subset chat answers actually use — fenced
 * code blocks, inline code, bold/italic, links, headings, and lists. Inline
 * code and code blocks render specially so the UI can attach a copy button.
 */

export function escapeHtml(input: string): string {
  return input.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}

function renderInline(text: string): string {
  let out = escapeHtml(text);
  // Inline code first, so ** inside code is preserved.
  out = out.replace(/`([^`]+)`/g, (_m, code: string) => `<code class="md-inline">${code}</code>`);
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|\W)\*([^*\n]+)\*(?=\W|$)/g, "$1<em>$2</em>");
  // Links: only http(s), to avoid javascript: URLs.
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return out;
}

/** Split into fenced-code segments and prose segments, then render each. */
export function renderMarkdown(src: string): string {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];
  let prose: string[] = [];
  let listType: "ul" | "ol" | null = null;

  const flushProse = () => {
    if (prose.length === 0) return;
    for (const raw of prose) {
      const line = raw.trimEnd();
      const heading = /^(#{1,4})\s+(.*)$/.exec(line);
      if (heading) {
        const level = heading[1]!.length;
        html.push(`<h${level + 2} class="md-h">${renderInline(heading[2]!)}</h${level + 2}>`);
        continue;
      }
      const ul = /^\s*[-*]\s+(.*)$/.exec(line);
      const ol = /^\s*\d+\.\s+(.*)$/.exec(line);
      if (ul) {
        if (listType !== "ul") { html.push('<ul class="md-list">'); listType = "ul"; }
        html.push(`<li>${renderInline(ul[1]!)}</li>`);
        continue;
      }
      if (ol) {
        if (listType !== "ol") { html.push('<ol class="md-list">'); listType = "ol"; }
        html.push(`<li>${renderInline(ol[1]!)}</li>`);
        continue;
      }
      if (listType) { html.push(`</${listType}>`); listType = null; }
      if (line === "") {
        html.push("<br/>");
      } else {
        html.push(`<p class="md-p">${renderInline(line)}</p>`);
      }
    }
    prose = [];
  };

  let i = 0;
  while (i < lines.length) {
    const fence = /^```(\w+)?\s*$/.exec(lines[i]!);
    if (fence) {
      flushProse();
      if (listType) { html.push(`</${listType}>`); listType = null; }
      const lang = fence[1] ?? "";
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i]!)) {
        codeLines.push(lines[i]!);
        i += 1;
      }
      i += 1; // skip closing fence
      const code = escapeHtml(codeLines.join("\n"));
      html.push(
        `<div class="md-code"><div class="md-code-head"><span>${escapeHtml(lang || "code")}</span>` +
          `<button type="button" class="md-copy" data-code="${encodeURIComponent(codeLines.join("\n"))}">Copy</button></div>` +
          `<pre><code>${code}</code></pre></div>`,
      );
      continue;
    }
    prose.push(lines[i]!);
    i += 1;
  }
  flushProse();
  if (listType) html.push(`</${listType}>`);
  return html.join("");
}
