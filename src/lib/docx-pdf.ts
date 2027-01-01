import type JSZip from "jszip";
import { PDFDocument, PDFPage, PDFImage, rgb } from "pdf-lib";
import { loadFace } from "./docx-font";

type NodeRef = Element | null | undefined;
const children = (e: NodeRef, n: string) =>
  Array.from(e?.children ?? []).filter((c) => c.localName === n);
const child = (e: NodeRef, n: string) => children(e, n)[0];
const all = (e: NodeRef, n: string) =>
  Array.from(e?.getElementsByTagNameNS("*", n) ?? []);
const attr = (e: NodeRef, k = "val") =>
  e?.getAttribute("w:" + k) ?? e?.getAttribute(k);
const num = (e: NodeRef, k = "val", fallback = 0) =>
  Number(attr(e, k) ?? fallback);
const on = (e: NodeRef) =>
  !!e && !["false", "0", "none", "nil", "off"].includes(attr(e) ?? "");
const color = (hex?: string | null) => {
  const c = /^[a-f\d]{6}$/i.test(hex ?? "") ? parseInt(hex!, 16) : 0;
  return rgb((c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255);
};
function unsupported(reason: string): never {
  throw Error(
    reason + ". Simplify the DOCX or export it from Word or LibreOffice.",
  );
}
type Box = {
  height: number;
  breakBefore?: boolean;
  paint: (page: PDFPage, x: number, top: number) => void;
};
type Item = {
  width: number;
  size: number;
  draw: (page: PDFPage, x: number, baseline: number) => void;
};

export async function renderWord(
  zip: JSZip,
  root: Element,
  read: (path: string, optional?: boolean) => Promise<Element | null>,
  numbering: Map<string, boolean>,
  progress?: (p: number) => void,
) {
  const pdf = await PDFDocument.create();
  const body = child(root, "body");
  const sect = child(body, "sectPr");
  const margins = child(sect, "pgMar"),
    size = child(sect, "pgSz");
  const W = num(size, "w", 12240) / 20,
    H = num(size, "h", 15840) / 20;
  const left = num(margins, "left", 1440) / 20,
    right = num(margins, "right", 1440) / 20;
  const top = num(margins, "top", 1440) / 20,
    bottom = num(margins, "bottom", 1440) / 20;
  const width = W - left - right;
  if (!(
    width > 0 &&
    H > top + bottom &&
    W <= 14400 &&
    H <= 14400 &&
    Math.min(left, right, top, bottom) >= 0
  ))
    unsupported("Invalid page dimensions");
  if (all(root, "sectPr").length > 1 || num(child(sect, "cols"), "num", 1) > 1)
    unsupported("Multiple sections or columns");
  const rels = await read("word/_rels/document.xml.rels", true);
  function target(id: string | null) {
    const r = all(rels, "Relationship").find((r) => attr(r, "Id") === id);
    const path = attr(r, "Target");
    if (!path || attr(r, "TargetMode") === "External" || path.includes(".."))
      unsupported("Missing or linked media");
    return path.startsWith("/") ? path.slice(1) : "word/" + path;
  }
  async function part(kind: string) {
    const refs = children(sect, kind + "Reference");
    if (refs.length > 1) unsupported("Multiple " + kind + " variants");
    return refs.length ? read(target(refs[0].getAttribute("r:id"))) : null;
  }
  const header = await part("header"),
    footer = await part("footer");
  const styles = await read("word/styles.xml", true);
  const styleMap = new Map(
    children(styles, "style").map((s) => [attr(s, "styleId"), s]),
  );
  const pictures = new Map<Element, PDFImage>();
  for (const part of [body, header, footer]) {
    if (!part) continue;
    for (const tag of [
      "object",
      "pict",
      "txbxContent",
      "altChunk",
      "oMath",
      "chart",
      "footnoteReference",
      "endnoteReference",
      "del",
      "ins",
      "sym",
      "vMerge",
      "vanish",
      "AlternateContent",
    ]) {
      if (all(part, tag).length)
        unsupported("Unsupported Word element (" + tag + ")");
    }
    if (
      all(part, "tbl").some((t) => t.parentElement !== body) ||
      all(part, "p").some(
        (p) => p.parentElement !== part && p.parentElement?.localName !== "tc",
      )
    )
      unsupported("Nested layout");
    for (const drawing of all(part, "drawing")) {
      const blips = all(drawing, "blip");
      if (part !== body || blips.length !== 1)
        unsupported("Unsupported drawing");
      const file = zip.file(target(blips[0].getAttribute("r:embed")));
      if (!file) unsupported("Missing picture");
      const data = await file.async("uint8array");
      pictures.set(
        drawing,
        data[0] === 137
          ? await pdf.embedPng(data)
          : data[0] === 255
            ? await pdf.embedJpg(data)
            : unsupported("Convert pictures to PNG or JPEG"),
      );
    }
  }
  const faces = await Promise.all(
    [
      "NotoSans-Regular",
      "NotoSans-Bold",
      "NotoSansDevanagari-Regular",
      "NotoSansDevanagari-Bold",
    ].map((name) => loadFace(name)),
  );
  const content = [body, header, footer]
    .map((part) => part?.textContent)
    .join("");
  const han = /[\u3000-\u303f\u3400-\u9fff]/u;
  const emoji = /[\u{1f300}-\u{1faff}]/u;
  const chineseFace = han.test(content)
    ? await loadFace("NotoSansSC-Regular")
    : null;
  const emojiFace = emoji.test(content)
    ? await loadFace("NotoEmoji-Regular")
    : null;
  progress?.(45);
  const counts = new Map<string, number>();
  const drawn = new Set<Element>();
  const seen = new Set<Element>();
  function paragraph(p: Element, available: number, pageNumber = 0): Box[] {
    const pr = child(p, "pPr"),
      style = attr(child(pr, "pStyle")) ?? "Normal";
    const styleNode = styleMap.get(style);
    const property = (n: string) =>
      child(pr, n) ?? child(child(styleNode, "pPr"), n);
    const heading = /^heading([1-9])/i.exec(style);
    const align = attr(property("jc")),
      spacing = property("spacing"),
      ind = property("ind");
    const inset = num(ind, "left") / 20,
      limit = available - num(ind, "right") / 20;
    const multiple =
      attr(spacing, "lineRule") === "exact"
        ? 1
        : num(spacing, "line", 240) / 240;
    const lines: Box[] = [];
    let items: Item[] = [],
      used = 0,
      offset = inset + (num(ind, "firstLine") - num(ind, "hanging")) / 20;
    let forced = on(property("pageBreakBefore"));
    const anchors: Box[] = [];
    function flush() {
      const row = items,
        start = offset;
      const fontSize = row.reduce(
        (a, b) => Math.max(a, b.size),
        row.length ? 0 : 11,
      );
      // An explicit page break alone starts the next page at the top margin.
      const height =
        forced && !row.length
          ? 0
          : fontSize *
            (fontSize >= 12 ? 1.36 : 1.33) *
            Math.max(row.length ? 1 : 0.25, multiple);
      const gap = Math.max(0, limit - start - used);
      const before = lines.length ? 0 : num(spacing, "before") / 20;
      const first = !lines.length;
      lines.push({
        height: height + before,
        breakBefore: forced,
        paint(page, x, y) {
          if (first) for (const a of anchors) a.paint(page, x, y);
          let pen =
            x +
            start +
            (align === "center"
              ? gap / 2
              : align === "right" || align === "end"
                ? gap
                : 0);
          for (const item of row) {
            item.draw(page, pen, H - y - before - fontSize);
            pen += item.width;
          }
        },
      });
      items = [];
      used = 0;
      offset = inset;
      forced = false;
    }
    function add(item: Item, space = false) {
      if (used + offset + item.width > limit + 0.01) {
        if (space) return;
        if (items.length) flush();
        if (offset + item.width > limit + 0.01)
          unsupported("A word or image exceeds the column width");
      }
      items.push(item);
      used += item.width;
    }
    function text(s: string, run?: Element) {
      const prop = (n: string) =>
        child(run, n) ?? child(child(styleNode, "rPr"), n);
      const bold = on(prop("b")) || !!heading,
        italic = on(prop("i")),
        underline = on(prop("u"));
      const ink = color(attr(prop("color")));
      for (const token of s.match(/\s+|\S+/gu) ?? []) {
        const parts = token
          .match(
            /[\u0900-\u097f\u200c\u200d]+|[\u3000-\u303f\u3400-\u9fff]+|[\u{1f300}-\u{1faff}]+|[^\u0900-\u097f\u200c\u200d\u3000-\u303f\u3400-\u9fff\u{1f300}-\u{1faff}]+/gu,
          )!
          .map((chunk) => {
            const hindi = /[\u0900-\u097f]/.test(chunk);
            const size =
              num(
                (hindi && child(run, "szCs")) || prop("sz") || prop("szCs"),
                "val",
                heading ? Math.max(24, 40 - 4 * Number(heading[1])) : 22,
              ) / 2;
            if (!(size > 0 && size < 1000)) unsupported("Invalid font size");
            const face = han.test(chunk)
              ? chineseFace!
              : emoji.test(chunk)
                ? emojiFace!
                : faces[
                    (hindi ? 2 : 0) + Number(bold || (hindi && on(prop("bCs"))))
                  ];
            return { ...face.shape(chunk, size), size };
          });
        const width = parts.reduce((a, b) => a + b.width, 0);
        add(
          {
            width,
            size: Math.max(...parts.map((c) => c.size)),
            draw(page, x, y) {
              if (underline)
                page.drawLine({
                  start: { x, y: y - 2 },
                  end: { x: x + width, y: y - 2 },
                  color: ink,
                  thickness: 0.6,
                });
              for (const part of parts) {
                part.draw(page, x, y, ink, italic);
                x += part.width;
              }
            },
          },
          /^\s/.test(token),
        );
      }
    }
    const list = attr(child(property("numPr"), "numId"));
    if (list && list !== "0") {
      const n = (counts.get(list) ?? 0) + 1;
      counts.set(list, n);
      text(numbering.get(list) ? n + ". " : "• ");
    }
    let field = false;
    for (const run of all(p, "r")) {
      const props = child(run, "rPr");
      for (const el of Array.from(run.children)) {
        switch (el.localName) {
          case "instrText":
            if (!/^PAGE$/i.test(el.textContent.trim()))
              unsupported("Unsupported dynamic field");
            field = true;
            break;
          case "t":
            seen.add(el);
            text(field ? String(pageNumber || 1) : el.textContent, props);
            field = false;
            break;
          case "tab":
            text("    ", props);
            break;
          case "cr":
          case "br":
            if (attr(el, "type") === "page") {
              if (items.length) flush();
              forced = true;
            } else flush();
            break;
          case "drawing": {
            const pic = pictures.get(el)!;
            const anchor = child(el, "anchor");
            const extent = child(anchor ?? child(el, "inline"), "extent");
            const w = num(extent, "cx") / 12700,
              h = num(extent, "cy") / 12700;
            if (!(w > 0 && h > 0 && w <= W && h <= H))
              unsupported("Invalid image dimensions");
            function paint(page: PDFPage, x: number, y: number) {
              if (x < 0 || y < 0 || x + w > W || y + h > H)
                unsupported("Picture outside the page");
              page.drawImage(pic, { x, y, width: w, height: h });
              const line = all(el, "ln")[0];
              if (line && !child(line, "noFill") && num(line, "w") > 0)
                page.drawRectangle({
                  x,
                  y,
                  width: w,
                  height: h,
                  borderWidth: num(line, "w") / 12700,
                  borderColor: color(
                    attr(child(child(line, "solidFill"), "srgbClr")),
                  ),
                });
              drawn.add(el);
            }
            if (anchor) {
              const pos = (axis: string, origin: number, margin: number) => {
                const node = child(anchor, axis);
                const val = child(node, "posOffset");
                if (!val) unsupported("Aligned floating image");
                const ref = attr(node, "relativeFrom");
                return (
                  (ref === "page" ? 0 : ref === "margin" ? margin : origin) +
                  Number(val.textContent) / 12700
                );
              };
              anchors.push({
                height: 0,
                paint(page, x, y) {
                  paint(
                    page,
                    pos("positionH", x, left),
                    H - pos("positionV", y, top) - h,
                  );
                },
              });
            } else add({ width: w, size: h, draw: paint });
            break;
          }
        }
      }
    }
    if (items.length || !lines.length || forced) flush();
    const last = lines[lines.length - 1];
    const border = child(property("pBdr"), "bottom");
    if (on(border)) {
      const draw = last.paint,
        dy = last.height;
      last.paint = (page, x, y) => {
        draw(page, x, y);
        page.drawLine({
          start: { x, y: H - y - dy },
          end: { x: x + available, y: H - y - dy },
          thickness: num(border, "sz", 4) / 8,
          color: color(attr(border, "color")),
        });
      };
    }
    last.height += num(spacing, "after") / 20;
    return lines;
  }

  const total = (boxes: Box[]) => boxes.reduce((a, b) => a + b.height, 0);
  function stack(boxes: Box[], page: PDFPage, x: number, y: number) {
    for (const b of boxes) {
      b.paint(page, x, y);
      y += b.height;
    }
  }
  function table(tbl: Element): Box[] {
    const rows = children(tbl, "tr"),
      grid = children(child(tbl, "tblGrid"), "gridCol").map(
        (c) => num(c, "w") / 20,
      );
    const borders = child(child(tbl, "tblPr"), "tblBorders");
    const columns = Math.max(
      ...rows.map((row) =>
        children(row, "tc").reduce(
          (n, c) => n + num(child(child(c, "tcPr"), "gridSpan"), "val", 1),
          0,
        ),
      ),
    );
    if (!columns || columns > 512) unsupported("Invalid table grid");
    if (!grid.length) grid.push(...Array(columns).fill(width / columns));
    const scale = Math.min(1, width / grid.reduce((a, b) => a + b, 0));
    return rows.map((row, i) => {
      let col = num(child(child(row, "trPr"), "gridBefore")),
        height = num(child(child(row, "trPr"), "trHeight")) / 20;
      const cells = children(row, "tc").map((tc) => {
        const pr = child(tc, "tcPr"),
          pad = child(pr, "tcMar"),
          fill = attr(child(pr, "shd"), "fill");
        const start = col;
        col += num(child(pr, "gridSpan"), "val", 1);
        const x = grid.slice(0, start).reduce((a, b) => a + b, 0) * scale;
        const w = grid.slice(start, col).reduce((a, b) => a + b, 0) * scale;
        const padding = (side: string) =>
          num(
            child(pad, side),
            "w",
            side === "left" || side === "right" ? 108 : 0,
          ) / 20;
        const l = padding("left"),
          t = padding("top");
        const content = children(tc, "p").flatMap((p) =>
          paragraph(p, w - l - padding("right")),
        );
        if (!(w > 0) || content.some((b) => b.breakBefore))
          unsupported("Invalid or split table cell");
        const h = t + total(content) + padding("bottom");
        height = Math.max(height, h);
        return (page: PDFPage, left: number, y: number) => {
          const a = left + x,
            b = a + w,
            u = H - y,
            v = u - height;
          if (fill && fill !== "auto")
            page.drawRectangle({
              x: a,
              y: v,
              width: w,
              height,
              color: color(fill),
            });
          function edge(
            side: string,
            inside: string,
            x: number,
            y: number,
            X: number,
            Y: number,
          ) {
            const e =
              child(child(pr, "tcBorders"), side) ??
              child(borders, inside || side);
            if (on(e))
              page.drawLine({
                start: { x, y },
                end: { x: X, y: Y },
                color: color(attr(e, "color")),
                thickness: num(e, "sz", 4) / 8,
              });
          }
          edge("left", start ? "insideV" : "", a, u, a, v);
          edge(
            "right",
            b < left + width - 0.1 && tc.nextElementSibling ? "insideV" : "",
            b,
            u,
            b,
            v,
          );
          edge("top", i ? "insideH" : "", a, u, b, u);
          edge("bottom", i < rows.length - 1 ? "insideH" : "", a, v, b, v);
          const align = attr(child(pr, "vAlign"));
          stack(
            content,
            page,
            a + l,
            y +
              t +
              (height - h) *
                (align === "center" ? 0.5 : align === "bottom" ? 1 : 0),
          );
        };
      });
      return {
        height,
        paint(page, x, y) {
          for (const draw of cells) draw(page, x, y);
        },
      };
    });
  }
  let page: PDFPage,
    cursor = top;
  function newPage() {
    const page = pdf.addPage([W, H]);
    const bg = attr(child(root, "background"), "color");
    if (bg && bg !== "auto")
      page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: color(bg) });
    const border = child(child(sect, "pgBorders"), "top");
    if (on(border)) {
      const d = num(border, "space");
      page.drawRectangle({
        x: d,
        y: d,
        width: W - 2 * d,
        height: H - 2 * d,
        borderColor: color(attr(border, "color")),
        borderWidth: num(border, "sz", 4) / 8,
      });
    }
    for (const part of [header, footer]) {
      if (!part) continue;
      const lines = children(part, "p").flatMap((p) =>
        paragraph(p, width, pdf.getPageCount()),
      );
      const first = part === header;
      const gap = num(margins, first ? "header" : "footer", 360) / 20;
      if (first) cursor = Math.max(cursor, gap + total(lines));
      else bottomSpace = Math.max(bottom, gap + total(lines));
      stack(lines, page, left, first ? gap : H - gap - total(lines));
    }
    return page;
  }
  let bottomSpace = bottom;
  page = newPage();
  for (const block of Array.from(body.children)) {
    if (block.localName === "sectPr") continue;
    const boxes =
      block.localName === "tbl"
        ? table(block)
        : block.localName === "p"
          ? paragraph(block, width)
          : unsupported("Unsupported document block");
    for (const box of boxes) {
      if (
        (box.breakBefore && cursor > top) ||
        cursor + box.height > H - bottomSpace
      ) {
        cursor = top;
        page = newPage();
      }
      if (!(box.height >= 0 && cursor + box.height <= H - bottomSpace))
        unsupported("A row or paragraph line exceeds the page");
      box.paint(page, left, cursor);
      cursor += box.height;
    }
  }
  if (
    drawn.size !== pictures.size ||
    [body, header, footer].some((part) =>
      all(part, "t").some((t) => !seen.has(t)),
    )
  )
    unsupported("Unplaced images or text");
  progress?.(85);
  for (const face of faces) face.embed(pdf);
  chineseFace?.embed(pdf);
  emojiFace?.embed(pdf);
  const data = await pdf.save();
  progress?.(100);
  return data;
}
