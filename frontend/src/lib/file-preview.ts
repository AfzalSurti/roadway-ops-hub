import type JSZip from "jszip";

export type PreviewKind = "pdf" | "image" | "tiff" | "word" | "table" | "slides" | "dxf" | "shp" | "html" | "text" | "video";

const KINDS: Record<string, PreviewKind> = {
  pdf: "pdf",
  jpg: "image", jpeg: "image", png: "image", gif: "image", webp: "image", bmp: "image", svg: "image",
  tif: "tiff", tiff: "tiff",
  docx: "word",
  xlsx: "table", xls: "table", xlsm: "table", ods: "table", csv: "table", dbf: "table",
  pptx: "slides",
  dxf: "dxf",
  shp: "shp",
  html: "html", htm: "html",
  txt: "text", prj: "text", cpg: "text", json: "text", geojson: "text", xml: "text", kml: "text", gml: "text", log: "text",
  mp4: "video", webm: "video"
};
export const PREVIEW_EXTENSIONS = Object.keys(KINDS);

/** "Plan.R2.dwg" as "Plan.R2" and ".dwg". */
export function splitName(name: string): [string, string] {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
}

/** How a file can be shown on the page; null when a browser cannot show it, such as DWG. */
export const previewKind = (name: string): PreviewKind | null => KINDS[splitName(name)[1].slice(1).toLowerCase()] ?? null;

/** Lines, points and texts of a drawing or map, with y going up. */
export type Drawing = {
  lines: Array<{ points: number[]; color?: string }>;
  dots: Array<[number, number]>;
  texts: Array<{ x: number; y: number; height: number; angle: number; text: string; color?: string }>;
};

/** The shapes of a .shp file. */
export function parseShp(data: ArrayBuffer): Drawing {
  const view = new DataView(data);
  if (data.byteLength < 100 || view.getInt32(0) !== 9994) throw new Error("This is not a valid SHP file.");
  const drawing: Drawing = { lines: [], dots: [], texts: [] };
  let at = 100;
  while (at + 12 <= data.byteLength) {
    const end = at + 8 + view.getInt32(at + 4) * 2;
    if (end > data.byteLength || end <= at + 8) break;
    const start = at + 8;
    // 1x and 2x are the same shapes with heights or measures after them.
    const type = view.getInt32(start, true) % 10;
    if (type === 1) drawing.dots.push([view.getFloat64(start + 4, true), view.getFloat64(start + 12, true)]);
    if (type === 8) {
      for (let i = 0; i < view.getInt32(start + 36, true); i++) drawing.dots.push([view.getFloat64(start + 40 + i * 16, true), view.getFloat64(start + 48 + i * 16, true)]);
    }
    if (type === 3 || type === 5) {
      const parts = view.getInt32(start + 36, true);
      const count = view.getInt32(start + 40, true);
      const first = start + 44 + parts * 4;
      for (let part = 0; part < parts; part++) {
        const to = part + 1 < parts ? view.getInt32(start + 48 + part * 4, true) : count;
        const points: number[] = [];
        for (let i = view.getInt32(start + 44 + part * 4, true); i < to; i++) points.push(view.getFloat64(first + i * 16, true), view.getFloat64(first + i * 16 + 8, true));
        drawing.lines.push({ points });
      }
    }
    at = end;
  }
  return drawing;
}

/** The column names and rows of a .dbf file, up to `limit` rows. Texts are UTF-8, or the old Windows letters where they are not. */
export function parseDbf(data: ArrayBuffer, limit: number): string[][] {
  const view = new DataView(data);
  if (data.byteLength < 33) throw new Error("This is not a valid DBF file.");
  const [records, header, length] = [view.getUint32(4, true), view.getUint16(8, true), view.getUint16(10, true)];
  const read = (at: number, size: number) => {
    const bytes = new Uint8Array(data, at, size);
    const text = new TextDecoder().decode(bytes);
    // A long text can be cut in the middle of its last letter; that is still UTF-8.
    const whole = text.replace(/\uFFFD+[\s\0]*$/, "");
    return (whole.includes("\uFFFD") ? new TextDecoder("windows-1252").decode(bytes) : whole).split("\0")[0].trim();
  };
  const fields: Array<{ name: string; size: number }> = [];
  for (let at = 32; at + 32 <= header && view.getUint8(at) !== 13; at += 32) fields.push({ name: read(at, 11), size: view.getUint8(at + 16) });
  const rows = [fields.map((f) => f.name)];
  for (let i = 0; i < records && rows.length <= limit; i++) {
    let at = header + i * length;
    if (at + length > data.byteLength) break;
    // * marks a deleted row.
    if (view.getUint8(at) === 42) continue;
    at += 1;
    rows.push(fields.map((f) => read((at += f.size) - f.size, f.size)));
  }
  return rows;
}

type DxfEntity = { type: string; groups: Array<[number, string]>; vertices: DxfEntity[] };
/** x' = a·x + c·y + e, y' = b·x + d·y + f */
type Matrix = [number, number, number, number, number, number];

const DXF_COLORS: Record<number, string> = { 1: "#dc2626", 2: "#a16207", 3: "#15803d", 4: "#0e7490", 5: "#1d4ed8", 6: "#a21caf", 8: "#6b7280", 9: "#9ca3af" };
const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]
];

/** The model of a text DXF file: lines, polylines, arcs, circles, curves, texts and blocks. Hatches are left out. */
export function parseDxf(source: string): Drawing {
  const rows = source.split(/\r\n|\r|\n/);
  if (source.startsWith("AutoCAD Binary")) throw new Error("This DXF is saved in binary form, which cannot be shown.");
  const drawing: Drawing = { lines: [], dots: [], texts: [] };
  const blocks = new Map<string, { base: [number, number]; entities: DxfEntity[] }>();
  const layers = new Map<string, { color: number; hidden: boolean }>();
  const model: DxfEntity[] = [];

  let section = "";
  let block: DxfEntity | null = null;
  let blockEntities: DxfEntity[] = [];
  let current: DxfEntity | null = null;
  let polyline: DxfEntity | null = null;

  const value = (e: DxfEntity, code: number) => e.groups.find((g) => g[0] === code)?.[1];
  const num = (e: DxfEntity, code: number, fallback = 0) => {
    const n = Number(value(e, code));
    return value(e, code) !== undefined && Number.isFinite(n) ? n : fallback;
  };
  const finish = () => {
    if (!current) return;
    if (current.type === "LAYER") layers.set(value(current, 2) ?? "", { color: Math.abs(num(current, 62, 7)), hidden: num(current, 62, 7) < 0 || (num(current, 70) & 1) === 1 });
    if (current.type === "BLOCK") {
      block = current;
      blockEntities = [];
    } else if (current.type === "ENDBLK" && block) {
      blocks.set((value(block, 2) ?? "").toUpperCase(), { base: [num(block, 10), num(block, 20)], entities: blockEntities });
      block = null;
    } else if (section === "ENTITIES" || section === "BLOCKS") {
      if (current.type === "VERTEX") polyline?.vertices.push(current);
      else if (current.type === "SEQEND") polyline = null;
      else {
        (section === "ENTITIES" ? model : blockEntities).push(current);
        polyline = current.type === "POLYLINE" ? current : null;
      }
    }
    current = null;
  };
  for (let i = 0; i + 1 < rows.length; i += 2) {
    const code = Number(rows[i]);
    const text = rows[i + 1];
    if (code === 0) {
      finish();
      const type = text.trim();
      if (type === "ENDSEC") section = "";
      current = { type, groups: [], vertices: [] };
    } else if (current?.type === "SECTION" && code === 2) section = text.trim();
    else current?.groups.push([code, text.trim()]);
  }
  finish();

  /** Points of an arc from one angle to another, in radians. */
  const arc = (cx: number, cy: number, r: number, from: number, to: number) => {
    const steps = Math.max(2, Math.ceil(Math.abs(to - from) / (Math.PI / 32)));
    return Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps).flatMap((a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  };
  /** Joins corners; a bulge between two of them is a curve. */
  const join = (corners: Array<{ x: number; y: number; bulge: number }>, closed: boolean) => {
    const points: number[] = [];
    const last = closed ? corners.length : corners.length - 1;
    for (let i = 0; i < corners.length; i++) {
      const p = corners[i];
      points.push(p.x, p.y);
      if (i >= last || !p.bulge) continue;
      const q = corners[(i + 1) % corners.length];
      const angle = 4 * Math.atan(p.bulge);
      const chord = Math.hypot(q.x - p.x, q.y - p.y);
      if (!chord) continue;
      const r = chord / 2 / Math.sin(angle / 2);
      const toCenter = Math.atan2(q.y - p.y, q.x - p.x) + Math.PI / 2 - angle / 2;
      const cx = p.x + r * Math.cos(toCenter);
      const cy = p.y + r * Math.sin(toCenter);
      const start = Math.atan2(p.y - cy, p.x - cx);
      points.push(...arc(cx, cy, Math.abs(r), start, start + angle));
    }
    if (closed && corners.length) points.push(corners[0].x, corners[0].y);
    return points;
  };

  let drawn = 0;
  const draw = (e: DxfEntity, matrix: Matrix, depth: number, blockColor?: string) => {
    const layer = layers.get(value(e, 8) ?? "");
    if (layer?.hidden || num(e, 67) === 1 || num(e, 60) === 1) return;
    if (++drawn > 2_000_000) throw new Error("This drawing is too big to show here.");
    const index = num(e, 62, 256);
    const color = index === 0 ? blockColor : DXF_COLORS[index === 256 ? (layer?.color ?? 7) : index];
    // Drawn seen from below: mirrored.
    const m: Matrix = num(e, 230, 1) < 0 && e.type !== "LINE" ? multiply(matrix, [-1, 0, 0, 1, 0, 0]) : matrix;
    const add = (points: number[]) => {
      const placed: number[] = [];
      for (let i = 0; i < points.length; i += 2) placed.push(m[0] * points[i] + m[2] * points[i + 1] + m[4], m[1] * points[i] + m[3] * points[i + 1] + m[5]);
      if (placed.length >= 4) drawing.lines.push({ points: placed, color });
    };
    const list = (code: number) => {
      const xs = e.groups.filter((g) => g[0] === code).map((g) => Number(g[1]));
      const ys = e.groups.filter((g) => g[0] === code + 10).map((g) => Number(g[1]));
      return xs.flatMap((x, i) => [x, ys[i] ?? 0]);
    };
    const x = num(e, 10);
    const y = num(e, 20);
    switch (e.type) {
      case "LINE":
        return add([x, y, num(e, 11), num(e, 21)]);
      case "LWPOLYLINE": {
        const corners: Array<{ x: number; y: number; bulge: number }> = [];
        for (const [code, text] of e.groups) {
          if (code === 10) corners.push({ x: Number(text), y: 0, bulge: 0 });
          else if (code === 20 && corners.length) corners[corners.length - 1].y = Number(text);
          else if (code === 42 && corners.length) corners[corners.length - 1].bulge = Number(text);
        }
        return add(join(corners, (num(e, 70) & 1) === 1));
      }
      case "POLYLINE":
        // 16 and 64 are surfaces, not lines.
        if (num(e, 70) & 80) return;
        return add(join(e.vertices.filter((v) => !(num(v, 70) & 16)).map((v) => ({ x: num(v, 10), y: num(v, 20), bulge: num(v, 42) })), (num(e, 70) & 1) === 1));
      case "CIRCLE":
        return add(arc(x, y, num(e, 40), 0, Math.PI * 2));
      case "ARC": {
        const from = (num(e, 50) * Math.PI) / 180;
        let to = (num(e, 51) * Math.PI) / 180;
        if (to <= from) to += Math.PI * 2;
        return add(arc(x, y, num(e, 40), from, to));
      }
      case "ELLIPSE": {
        const mx = num(e, 11);
        const my = num(e, 21);
        const ratio = num(e, 40, 1);
        const unit = arc(0, 0, 1, num(e, 41), num(e, 42, Math.PI * 2));
        const points: number[] = [];
        for (let i = 0; i < unit.length; i += 2) points.push(x + mx * unit[i] - my * ratio * unit[i + 1], y + my * unit[i] + mx * ratio * unit[i + 1]);
        return add(points);
      }
      case "SPLINE":
        return add(list(11).length ? list(11) : list(10));
      case "SOLID":
      case "3DFACE":
        return add([x, y, num(e, 11), num(e, 21), num(e, 12), num(e, 22), x, y]);
      case "POINT":
        drawing.dots.push([m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
        return;
      case "TEXT":
      case "ATTRIB":
      case "MTEXT": {
        const text = e.groups
          .filter((g) => g[0] === 1 || g[0] === 3)
          .map((g) => g[1])
          .join("")
          .replace(/\\P/g, " ")
          .replace(/\\[A-Za-z][^;\\]*;|[{}]/g, "")
          .replace(/%%[cC]/g, "Ø")
          .replace(/%%[dD]/g, "°")
          .replace(/%%[pP]/g, "±")
          .replace(/%%[uUoO]/g, "");
        const angle = e.type === "MTEXT" && value(e, 11) !== undefined ? Math.atan2(num(e, 21), num(e, 11)) : (num(e, 50) * Math.PI) / 180;
        if (!text.trim()) return;
        drawing.texts.push({
          x: m[0] * x + m[2] * y + m[4],
          y: m[1] * x + m[3] * y + m[5],
          height: num(e, 40, 1) * Math.hypot(m[2], m[3]),
          angle: angle + Math.atan2(m[1], m[0]),
          text,
          color
        });
        return;
      }
      case "INSERT":
      case "DIMENSION": {
        const target = blocks.get((value(e, 2) ?? "").toUpperCase());
        if (!target || depth > 12) return;
        if (e.type === "DIMENSION") return target.entities.forEach((child) => draw(child, matrix, depth + 1, color));
        const angle = (num(e, 50) * Math.PI) / 180;
        const [cos, sin, sx, sy] = [Math.cos(angle), Math.sin(angle), num(e, 41, 1), num(e, 42, 1)];
        for (let row = 0; row < Math.min(200, num(e, 71, 1)); row++) {
          for (let column = 0; column < Math.min(200, num(e, 70, 1)); column++) {
            const [dx, dy] = [column * num(e, 44), row * num(e, 45)];
            const place = multiply(m, [cos * sx, sin * sx, -sin * sy, cos * sy, x + cos * dx - sin * dy, y + sin * dx + cos * dy]);
            const child = multiply(place, [1, 0, 0, 1, -target.base[0], -target.base[1]]);
            target.entities.forEach((entity) => draw(entity, child, depth + 1, color));
          }
        }
      }
    }
  };
  model.forEach((e) => draw(e, [1, 0, 0, 1, 0, 0], 0));
  return drawing;
}

/** Draws on a white sheet, at most `longest` pixels wide or high. */
export function paintDrawing(canvas: HTMLCanvasElement, drawing: Drawing, longest = 4000) {
  let [left, bottom, right, top] = [Infinity, Infinity, -Infinity, -Infinity];
  const see = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    left = Math.min(left, x);
    right = Math.max(right, x);
    bottom = Math.min(bottom, y);
    top = Math.max(top, y);
  };
  for (const line of drawing.lines) for (let i = 0; i < line.points.length; i += 2) see(line.points[i], line.points[i + 1]);
  drawing.dots.forEach(([x, y]) => see(x, y));
  drawing.texts.forEach((t) => see(t.x, t.y));
  if (left === Infinity) throw new Error("There is nothing to show in this file.");
  const [width, height] = [right - left || 1, top - bottom || 1];
  const margin = longest * 0.02;
  const scale = (longest - 2 * margin) / Math.max(width, height);
  canvas.width = Math.max(200, width * scale + 2 * margin);
  canvas.height = Math.max(200, height * scale + 2 * margin);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot show drawings.");
  const px = (x: number) => margin + (x - left) * scale;
  const py = (y: number) => margin + (top - y) * scale;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.lineWidth = 2;
  context.lineJoin = "round";
  for (const { points, color } of drawing.lines) {
    context.strokeStyle = color ?? "#111827";
    context.beginPath();
    for (let i = 0; i < points.length; i += 2) context.lineTo(px(points[i]), py(points[i + 1]));
    context.stroke();
  }
  context.fillStyle = "#1d4ed8";
  for (const [x, y] of drawing.dots) context.fillRect(px(x) - 3, py(y) - 3, 6, 6);
  for (const t of drawing.texts) {
    const size = t.height * scale;
    // Too small to read, and thousands of them are slow.
    if (size < 3) continue;
    context.save();
    context.translate(px(t.x), py(t.y));
    context.rotate(-t.angle);
    context.font = `${size}px Arial, sans-serif`;
    context.fillStyle = t.color ?? "#111827";
    context.fillText(t.text, 0, 0);
    context.restore();
  }
}

type Run = { text: string; size?: number; bold: boolean; color?: string };
export type SlideShape = {
  x: number;
  y: number;
  w: number;
  h: number;
  paragraphs?: Array<{ align?: string; runs: Run[] }>;
  table?: string[][];
  image?: Blob;
};
export type Slides = { width: number; height: number; slides: SlideShape[][] };

const EMU = 9525;
const IMAGE_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml" };

/** The texts, tables and pictures of a .pptx with their places. Effects and drawn shapes are left out. */
export async function readPptx(data: ArrayBuffer): Promise<Slides> {
  const { default: Zip } = await import("jszip");
  const zip: JSZip = await Zip.loadAsync(data);
  const xml = async (path: string) => new DOMParser().parseFromString((await zip.file(path)?.async("text")) ?? "<x/>", "application/xml");
  const all = (node: Document | Element, name: string) => Array.from(node.getElementsByTagNameNS("*", name));
  const one = (node: Document | Element | undefined, name: string) => (node ? all(node, name)[0] : undefined);
  /** Relation id → path of the part it points to. */
  const relations = async (path: string) => {
    const folder = path.slice(0, path.lastIndexOf("/"));
    const doc = await xml(`${folder}/_rels/${path.slice(folder.length + 1)}.rels`);
    return new Map(
      all(doc, "Relationship").map((r) => {
        const target = r.getAttribute("Target") ?? "";
        const path = target.startsWith("/") ? target.slice(1) : new URL(target, `http://x/${folder}/`).pathname.slice(1);
        return [r.getAttribute("Id") ?? "", { path: decodeURIComponent(path), type: r.getAttribute("Type") ?? "" }] as const;
      })
    );
  };
  const relId = (e?: Element, name = "id") => Array.from(e?.attributes ?? []).find((a) => a.localName === name && a.prefix)?.value ?? "";
  const number = (e: Element | undefined, name: string) => Number(e?.getAttribute(name) ?? 0);
  const boxOf = (shape?: Element) => {
    const place = one(shape, "xfrm");
    const [off, ext] = [one(place, "off"), one(place, "ext")];
    return off && ext ? { x: number(off, "x") / EMU, y: number(off, "y") / EMU, w: number(ext, "cx") / EMU, h: number(ext, "cy") / EMU } : null;
  };
  const textOf = (body: Element) =>
    all(body, "p").map((p) => ({
      align: { ctr: "center", r: "right", just: "justify" }[one(p, "pPr")?.getAttribute("algn") ?? ""],
      runs: all(p, "r").map((r) => {
        const style = one(r, "rPr");
        const color = one(one(style, "solidFill"), "srgbClr")?.getAttribute("val");
        return { text: one(r, "t")?.textContent ?? "", size: number(style, "sz") / 100 || undefined, bold: style?.getAttribute("b") === "1", color: color ? `#${color}` : undefined };
      })
    }));

  const main = "ppt/presentation.xml";
  const presentation = await xml(main);
  const mainRelations = await relations(main);
  const size = one(presentation, "sldSz");
  const slides: SlideShape[][] = [];
  for (const id of all(presentation, "sldId")) {
    const path = mainRelations.get(relId(id))?.path;
    if (!path) continue;
    const slide = await xml(path);
    const links = await relations(path);
    const layoutPath = [...links.values()].find((r) => r.type.endsWith("/slideLayout"))?.path;
    const layout = layoutPath ? await xml(layoutPath) : undefined;
    const masterPath = layoutPath ? [...(await relations(layoutPath)).values()].find((r) => r.type.endsWith("/slideMaster"))?.path : undefined;
    const master = masterPath ? await xml(masterPath) : undefined;
    /** A title or text box without its own place takes it from the slide's layout. */
    const inherited = (shape: Element) => {
      const holder = one(shape, "ph");
      if (!holder) return null;
      const type = (holder.getAttribute("type") ?? "body").replace("ctrTitle", "title");
      for (const parent of [layout, master]) {
        const found = parent && all(parent, "sp").find((s) => {
          const ph = one(s, "ph");
          return ph && (holder.getAttribute("idx") ? ph.getAttribute("idx") === holder.getAttribute("idx") : (ph.getAttribute("type") ?? "body").replace("ctrTitle", "title") === type);
        });
        const box = found && boxOf(found);
        if (box) return box;
      }
      return null;
    };

    const shapes: SlideShape[] = [];
    for (const element of Array.from(slide.getElementsByTagNameNS("*", "*"))) {
      if (element.localName === "sp") {
        const body = one(element, "txBody");
        const box = boxOf(element) ?? inherited(element);
        if (body && box && body.textContent?.trim()) shapes.push({ ...box, paragraphs: textOf(body) });
      } else if (element.localName === "pic") {
        const target = links.get(relId(one(element, "blip"), "embed"))?.path ?? "";
        const type = IMAGE_TYPES[target.split(".").pop()?.toLowerCase() ?? ""];
        const box = boxOf(element);
        const bytes = type && box ? await zip.file(target)?.async("arraybuffer") : undefined;
        if (box && bytes) shapes.push({ ...box, image: new Blob([bytes], { type }) });
      } else if (element.localName === "graphicFrame" && one(element, "tbl")) {
        const box = boxOf(element);
        if (box) shapes.push({ ...box, table: all(element, "tr").map((row) => all(row, "tc").map((cell) => all(cell, "p").map((p) => p.textContent).join("\n"))) });
      }
    }
    slides.push(shapes);
  }
  if (!slides.length) throw new Error("There are no slides to show in this file.");
  return { width: number(size, "cx") / EMU || 960, height: number(size, "cy") / EMU || 540, slides };
}
