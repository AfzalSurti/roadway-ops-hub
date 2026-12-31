import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { formatSize } from "@/lib/data-share";
import { paintDrawing, parseDbf, parseDxf, parseShp, previewKind, readPptx, splitName, type PreviewKind, type Slides } from "@/lib/file-preview";

const MAX_ROWS = 1000;
const MAX_TIFF_PAGES = 10;

/** Runs the work once and keeps its result; an error is shown in place of the file. */
function useWork<T>(work: () => Promise<T>) {
  const [result, setResult] = useState<{ value?: T; error?: string }>({});
  const first = useRef(work);
  useEffect(() => {
    let active = true;
    first.current().then(
      (value) => active && setResult({ value }),
      (e) => active && setResult({ error: e instanceof Error && e.message ? e.message : "This file cannot be shown." })
    );
    return () => {
      active = false;
    };
  }, []);
  return result;
}

function Waiting({ text, error }: { text: string; error?: string }) {
  return error ? (
    <p role="alert" className="p-6 text-center text-sm text-destructive">{error}</p>
  ) : (
    <p className="flex items-center justify-center gap-2 p-6 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> {text}
    </p>
  );
}

function PdfPage({ pdf, number, ratio, zoom }: { pdf: PDFDocumentProxy; number: number; ratio: number; zoom: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: "800px" });
    if (canvas.current) observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const target = canvas.current;
    if (!near || !target) return;
    let task: { cancel: () => void; promise: Promise<void> } | undefined;
    let active = true;
    void pdf.getPage(number).then((page) => {
      if (!active) return;
      const width = Math.min(5000, target.clientWidth * window.devicePixelRatio);
      const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
      target.width = viewport.width;
      target.height = viewport.height;
      const context = target.getContext("2d");
      if (!context) return;
      task = page.render({ canvasContext: context, viewport });
      task.promise.catch(() => undefined);
    });
    return () => {
      active = false;
      task?.cancel();
      // Pages out of sight give their memory back.
      target.width = 0;
    };
  }, [near, pdf, number, zoom]);
  return <canvas ref={canvas} aria-label={`Page ${number}`} className="mb-3 block w-full bg-white shadow" style={{ aspectRatio: ratio }} />;
}

function PdfView({ data, zoom }: { data: Blob; zoom: number }) {
  const { value, error } = useWork(async () => {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    // The worker is loaded here, so no separate file has to be served for it.
    (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker ??= await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
    const pdf = (await pdfjs.getDocument({ data: await data.arrayBuffer(), isEvalSupported: false }).promise) as PDFDocumentProxy;
    const { width, height } = (await pdf.getPage(1)).getViewport({ scale: 1 });
    return { pdf, ratio: width / height };
  });
  if (!value) return <Waiting text="Opening the PDF..." error={error} />;
  return (
    <>
      {Array.from({ length: value.pdf.numPages }, (_, i) => (
        <PdfPage key={i} pdf={value.pdf} number={i + 1} ratio={value.ratio} zoom={zoom} />
      ))}
    </>
  );
}

function ImageView({ data, name }: { data: Blob; name: string }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const extension = splitName(name)[1].slice(1).toLowerCase();
    const made = URL.createObjectURL(new Blob([data], { type: extension === "svg" ? "image/svg+xml" : data.type }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [data, name]);
  if (failed) return <Waiting text="" error="This picture cannot be shown." />;
  return url ? <img src={url} alt={name} draggable={false} className="block w-full bg-white" onError={() => setFailed(true)} /> : null;
}

/** TIFF pages, DXF drawings and SHP maps are painted, then shown. */
function PaintedView({ data, kind }: { data: Blob; kind: PreviewKind }) {
  const box = useRef<HTMLDivElement>(null);
  const { value: note, error } = useWork(async () => {
    const make = () => {
      const canvas = document.createElement("canvas");
      canvas.className = "mb-3 block h-auto w-full bg-white shadow";
      box.current?.append(canvas);
      return canvas;
    };
    if (kind === "dxf") paintDrawing(make(), parseDxf(await data.text()));
    else if (kind === "shp") paintDrawing(make(), parseShp(await data.arrayBuffer()));
    else {
      const { default: UTIF } = await import("utif2");
      const bytes = await data.arrayBuffer();
      const pages = UTIF.decode(bytes);
      for (const page of pages.slice(0, MAX_TIFF_PAGES)) {
        UTIF.decodeImage(bytes, page);
        if (!page.width || page.width * page.height > 250_000_000) throw new Error("This TIFF is too big to show here.");
        const canvas = make();
        canvas.width = page.width;
        canvas.height = page.height;
        const pixels = new Uint8ClampedArray(UTIF.toRGBA8(page));
        canvas.getContext("2d")?.putImageData(new ImageData(pixels, page.width, page.height), 0, 0);
      }
      if (pages.length > MAX_TIFF_PAGES) return `The first ${MAX_TIFF_PAGES} of ${pages.length} pages are shown.`;
    }
    return "";
  });
  return (
    <>
      {note === undefined ? <Waiting text="Drawing..." error={error} /> : null}
      <div ref={box} />
      {note ? <p className="text-center text-xs text-muted-foreground">{note}</p> : null}
    </>
  );
}

function WordView({ data }: { data: Blob }) {
  const box = useRef<HTMLDivElement>(null);
  const { value, error } = useWork(async () => {
    const { renderAsync } = await import("docx-preview");
    if (!box.current) return true;
    // Web pages placed inside a Word file are not run.
    await renderAsync(data, box.current, undefined, { renderAltChunks: false, ignoreLastRenderedPageBreak: false });
    box.current.querySelectorAll("a[href]").forEach((a) => a.removeAttribute("href"));
    return true;
  });
  return (
    <>
      {value ? null : <Waiting text="Opening the document..." error={error} />}
      <div ref={box} className="overflow-x-auto text-black" />
    </>
  );
}

function TableView({ data, name }: { data: Blob; name: string }) {
  const [sheet, setSheet] = useState(0);
  const { value: sheets, error } = useWork(async () => {
    if (/\.dbf$/i.test(name)) return [{ title: name, rows: parseDbf(await data.arrayBuffer(), MAX_ROWS) }];
    const XLSX = await import("xlsx");
    const isText = /\.csv$/i.test(name);
    const book = isText
      ? XLSX.read(await data.text(), { type: "string", sheetRows: MAX_ROWS + 1, raw: true })
      : XLSX.read(await data.arrayBuffer(), { type: "array", sheetRows: MAX_ROWS + 1 });
    return book.SheetNames.map((title) => ({ title, rows: XLSX.utils.sheet_to_json<string[]>(book.Sheets[title], { header: 1, raw: false, defval: "" }) }));
  });
  if (!sheets) return <Waiting text="Opening the table..." error={error} />;
  const rows = sheets[sheet]?.rows ?? [];
  return (
    <div>
      {sheets.length > 1 ? (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {sheets.map((s, i) => (
            <Button key={s.title} size="sm" variant={i === sheet ? "default" : "outline"} onClick={() => setSheet(i)}>
              {s.title}
            </Button>
          ))}
        </div>
      ) : null}
      <div className="overflow-x-auto bg-white text-black">
        <table className="text-xs">
          <tbody>
            {rows.slice(0, MAX_ROWS).map((row, i) => (
              <tr key={i}>
                <td className="border border-gray-300 bg-gray-100 px-1.5 text-gray-500">{i + 1}</td>
                {row.map((cell, j) => (
                  <td key={j} className="max-w-[24rem] whitespace-pre-wrap border border-gray-300 px-1.5 py-0.5 align-top">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 ? <p className="p-4 text-center text-sm text-muted-foreground">This sheet is empty.</p> : null}
      {rows.length > MAX_ROWS ? <p className="mt-2 text-xs text-muted-foreground">The first {MAX_ROWS} rows are shown.</p> : null}
    </div>
  );
}

function Slide({ shapes, size }: { shapes: Slides["slides"][number]; size: Slides }) {
  const [urls, setUrls] = useState<Array<string | undefined>>([]);
  useEffect(() => {
    const made = shapes.map((s) => (s.image ? URL.createObjectURL(s.image) : undefined));
    setUrls(made);
    return () => made.forEach((url) => url && URL.revokeObjectURL(url));
  }, [shapes]);
  // Every length is a share of the slide's width, so the slide fits any screen and zoom.
  const part = (pixels: number) => `${(pixels / size.width) * 100}cqw`;
  return (
    <div className="mb-3 bg-white shadow" style={{ containerType: "inline-size" }}>
      <div className="relative overflow-hidden text-black" style={{ height: part(size.height) }}>
        {shapes.map((s, i) => (
          <div key={i} className="absolute" style={{ left: part(s.x), top: part(s.y), width: part(s.w), height: part(s.h), fontSize: part(24) }}>
            {s.image && urls[i] ? <img src={urls[i]} alt="" draggable={false} className="h-full w-full" /> : null}
            {s.paragraphs?.map((p, k) => (
              <p key={k} className="min-h-[1em] leading-tight" style={{ textAlign: p.align as React.CSSProperties["textAlign"] }}>
                {p.runs.map((r, j) => (
                  <span key={j} style={{ fontSize: r.size ? part((r.size * 96) / 72) : undefined, fontWeight: r.bold ? 700 : undefined, color: r.color }}>
                    {r.text}
                  </span>
                ))}
              </p>
            ))}
            {s.table ? (
              <table className="w-full" style={{ fontSize: part(14) }}>
                <tbody>
                  {s.table.map((row, k) => (
                    <tr key={k}>
                      {row.map((cell, j) => (
                        <td key={j} className="whitespace-pre-wrap border border-gray-400 px-[0.3em] align-top">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function SlidesView({ data }: { data: Blob }) {
  const { value, error } = useWork(async () => readPptx(await data.arrayBuffer()));
  if (!value) return <Waiting text="Opening the slides..." error={error} />;
  return (
    <>
      <p className="mb-2 text-center text-xs text-muted-foreground">Simple view: texts, tables and pictures. Colours and effects may look different.</p>
      {value.slides.map((shapes, i) => (
        <Slide key={i} shapes={shapes} size={value} />
      ))}
    </>
  );
}

function TextView({ data, isPage }: { data: Blob; isPage: boolean }) {
  const { value, error } = useWork(() => (isPage ? data : data.slice(0, 1024 * 1024)).text());
  if (value === undefined) return <Waiting text="Opening the file..." error={error} />;
  // The empty sandbox stops a shared web page from running anything.
  if (isPage) return <iframe title="Web page" sandbox="" srcDoc={value} className="h-[75vh] w-full bg-white" />;
  return <pre className="whitespace-pre-wrap break-words bg-white p-4 text-xs text-black">{value}</pre>;
}

function VideoView({ data }: { data: Blob }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const made = URL.createObjectURL(data);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [data]);
  return url ? <video src={url} controls controlsList="nodownload" disablePictureInPicture className="w-full" /> : null;
}

/** One shared file, shown on our page with nothing to save it. */
export function FilePreview({ access, file, onClose }: { access: string; file: { id: string; name: string; size: number }; onClose: () => void }) {
  const kind = previewKind(file.name);
  const [zoom, setZoom] = useState(100);
  const [received, setReceived] = useState(0);
  const { value: data, error } = useWork(() => api.getDataShareFile(access, file.id, "preview", setReceived));
  const zooms = kind === "pdf" || kind === "image" || kind === "tiff" || kind === "dxf" || kind === "shp" || kind === "slides";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[94vh] max-w-[96vw] flex-col gap-3 p-4 print:hidden" onContextMenu={(e) => e.preventDefault()}>
        <div className="flex flex-wrap items-center gap-2 pr-8">
          <DialogTitle className="min-w-0 flex-1 truncate text-base">{file.name}</DialogTitle>
          <DialogDescription className="sr-only">Preview of the file</DialogDescription>
          {zooms && data ? (
            <div className="flex items-center gap-1">
              <Button size="icon" variant="outline" className="h-8 w-8" aria-label="Zoom out" disabled={zoom <= 25} onClick={() => setZoom(zoom - (zoom > 100 ? 50 : 25))}>
                <ZoomOut className="h-4 w-4" />
              </Button>
              <span className="w-12 text-center text-xs">{zoom}%</span>
              <Button size="icon" variant="outline" className="h-8 w-8" aria-label="Zoom in" disabled={zoom >= 500} onClick={() => setZoom(zoom + (zoom >= 100 ? 50 : 25))}>
                <ZoomIn className="h-4 w-4" />
              </Button>
            </div>
          ) : null}
        </div>
        <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-secondary/40 p-3">
          {data ? (
            <div className="mx-auto" style={zooms ? { width: `${zoom}%` } : undefined}>
              {kind === "pdf" ? <PdfView data={data} zoom={zoom} /> : null}
              {kind === "image" ? <ImageView data={data} name={file.name} /> : null}
              {kind === "tiff" || kind === "dxf" || kind === "shp" ? <PaintedView data={data} kind={kind} /> : null}
              {kind === "word" ? <WordView data={data} /> : null}
              {kind === "table" ? <TableView data={data} name={file.name} /> : null}
              {kind === "slides" ? <SlidesView data={data} /> : null}
              {kind === "html" || kind === "text" ? <TextView data={data} isPage={kind === "html"} /> : null}
              {kind === "video" ? <VideoView data={data} /> : null}
            </div>
          ) : (
            <Waiting text={`Loading ${formatSize(received)} of ${formatSize(file.size)}`} error={error} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
