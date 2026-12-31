/* eslint-disable @typescript-eslint/no-explicit-any -- fixtures carry only the fields read */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { dataShareState, makeShareToken, PREVIEW_EXTENSIONS as SERVER_PREVIEWS, readShareToken } from "../../../backend/src/utils/data-share";
import { dataShareProjectSchema, dataShareSchema, dataShareUpdateSchema } from "../../../backend/src/validators/data-share.validator";
import ClientSharePage from "@/components/data-sharing/ClientSharePage";
import DataSharingPage from "@/components/data-sharing/DataSharingPage";
import { api, authStorage } from "@/lib/api";
import { AuthProvider } from "@/lib/auth";
import { CHUNK_BYTES, openDuration, uploadShareFiles } from "@/lib/data-share";
import { parseDbf, parseDxf, parseShp, PREVIEW_EXTENSIONS, previewKind } from "@/lib/file-preview";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

const later = new Date(Date.now() + 86400000);

function show(page: React.ReactNode, path = "/") {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>{page}</AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const share = (extra: object = {}): any => ({
  id: "s1",
  state: "ACTIVE",
  description: "Survey drawings",
  expiresAt: later.toISOString(),
  maxOpens: 5,
  openCount: 1,
  lastOpenedAt: null,
  disabledAt: null,
  createdAt: new Date().toISOString(),
  token: "s1.secret",
  shareProject: { id: "p1", projectNumber: "TEST01", projectName: "Test Road", clientName: "" },
  createdBy: { id: "u1", name: "Test Employee", role: "EMPLOYEE" },
  files: [{ id: "f1", name: "a.shp", size: 10, received: 10, allowDownload: false }],
  ...extra
});

it("stops a link when it is disabled, expired, used up, not uploaded or its files are gone", () => {
  const ok = { expiresAt: later, maxOpens: 2, openCount: 1, disabledAt: null, filesDeletedAt: null, files: [{ size: 5, received: 5 }] };
  expect(dataShareState(ok)).toBe("ACTIVE");
  expect(dataShareState({ ...ok, openCount: 2 })).toBe("LIMIT_REACHED");
  expect(dataShareState({ ...ok, openCount: 900, maxOpens: null })).toBe("ACTIVE");
  expect(dataShareState({ ...ok, expiresAt: new Date(0) })).toBe("EXPIRED");
  expect(dataShareState({ ...ok, disabledAt: new Date() })).toBe("DISABLED");
  expect(dataShareState({ ...ok, files: [{ size: 5, received: 4 }] })).toBe("UPLOADING");
  expect(dataShareState({ ...ok, filesDeletedAt: new Date() })).toBe("FILES_DELETED");
});

it("reads only the tokens it made, each for its own use", () => {
  const token = makeShareToken("share", "abc", "secret");
  expect(readShareToken("share", token, "secret")).toBe("abc");
  expect(readShareToken("open", token, "secret")).toBeNull();
  expect(readShareToken("share", token, "other")).toBeNull();
  expect(readShareToken("share", token.replace("abc", "abd"), "secret")).toBeNull();
  expect(readShareToken("share", "abc", "secret")).toBeNull();
});

it("checks the project and the link; the client name is optional and every file type is taken", () => {
  expect(dataShareProjectSchema.safeParse({ projectId: "p1" }).success).toBe(true);
  expect(dataShareProjectSchema.safeParse({ projectNumber: "X1", projectName: "Road" }).success).toBe(true);
  expect(dataShareProjectSchema.safeParse({ projectNumber: "X1" }).success).toBe(false);
  const names = ["a.cpg", "a.dbf", "a.prj", "a.sbn", "a.sbx", "a.shp", "a.shx", "a.tiff", "a.dwg", "a.dxf", "a.pptx", "a.docx", "a.xlsx", "a.pdf", "a.html", "noextension"];
  const input = { description: "For design", expiresAt: later.toISOString(), maxOpens: null, files: names.map((name) => ({ name, size: 1 })) };
  expect(dataShareSchema.safeParse(input).success).toBe(true);
  expect(dataShareSchema.safeParse({ ...input, files: [] }).success).toBe(false);
  expect(dataShareSchema.safeParse({ ...input, files: [{ name: "big.tiff", size: 501 * 1024 * 1024 }] }).success).toBe(false);
  expect(dataShareUpdateSchema.safeParse({ maxOpens: 0 }).success).toBe(false);
});

it("uploads in pieces, and goes on after a piece fails", async () => {
  const file = new File([new Uint8Array(CHUNK_BYTES + 5)], "a.tiff");
  const sent: number[] = [];
  let failed = false;
  await uploadShareFiles(
    share({ files: [{ id: "f1", name: "a.tiff", size: file.size, received: 0 }] }),
    [file],
    async (_id, offset, chunk) => {
      if (offset && !failed) {
        failed = true;
        throw new Error("network");
      }
      sent.push(offset);
      return { received: offset + chunk.size };
    },
    () => undefined,
    0
  );
  expect(sent).toEqual([0, CHUNK_BYTES]);
  expect(failed).toBe(true);
});

it("tells how long a link was open", () => {
  const openedAt = "2026-12-31T10:00:00Z";
  expect(openDuration({ openedAt, lastSeenAt: "2026-12-31T10:00:20Z" })).toBe("Less than 1 min");
  expect(openDuration({ openedAt, lastSeenAt: "2026-12-31T11:05:00Z" })).toBe("1 h 5 min");
});

it("shows a preview without Download, and Download only where the sender allows it; a refresh is not a new opening", async () => {
  vi.spyOn(api, "getDataShareLink").mockResolvedValue({ projectNumber: "TEST01", projectName: "Test Road", clientName: "", description: "Survey drawings", senderName: "Test Employee", sentAt: later.toISOString(), expiresAt: later.toISOString(), opensLeft: 3, fileCount: 1, totalSize: 10 });
  const open = vi.spyOn(api, "openDataShareLink").mockResolvedValue({ access: "o1.secret" });
  vi.spyOn(api, "dataShareSeen").mockResolvedValue({ files: [
      { id: "f1", name: "a.shp", size: 10, allowDownload: false },
      { id: "f2", name: "plan.dwg", size: 10, allowDownload: false },
      { id: "f3", name: "b.dwg", size: 10, allowDownload: true }
    ]
  });

  const page = show(<ClientSharePage />, "/share#s1.secret");
  const button = await screen.findByRole("button", { name: /Open 1 file/ });
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(await screen.findByRole("button", { name: "Preview a.shp" })).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /^Download/ }).map((b) => b.getAttribute("aria-label"))).toEqual(["Download b.dwg"]);
  expect(screen.getByText(/Preview not available/)).toBeInTheDocument();
  page.unmount();

  show(<ClientSharePage />, "/share#s1.secret");
  expect(await screen.findByRole("button", { name: "Preview a.shp" })).toBeInTheDocument();
  expect(open).toHaveBeenCalledTimes(1);
});

it("lets the sender disable a link and give it more openings; the admin sees who sent it and can send too", async () => {
  vi.spyOn(api, "getDataShares").mockResolvedValue([share()]);
  vi.spyOn(api, "getDataShareOpens").mockResolvedValue([]);
  const update = vi.spyOn(api, "updateDataShare").mockResolvedValue(share());
  authStorage.setSession({ accessToken: "a", refreshToken: "r", user: { id: "u1", name: "Test Employee", email: "e@example.com", role: "EMPLOYEE" } as any });

  const page = show(<DataSharingPage />);
  expect(await screen.findByRole("button", { name: /Send Data/ })).toBeInTheDocument();
  expect(screen.queryByText("Sent by")).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "TEST01" }));
  const updateFile = vi.spyOn(api, "updateDataShareFile").mockResolvedValue({} as any);
  const name = await screen.findByLabelText("Name of a.shp");
  fireEvent.change(name, { target: { value: "Final alignment" } });
  fireEvent.blur(name);
  await waitFor(() => expect(updateFile).toHaveBeenCalledWith("f1", { name: "Final alignment.shp" }));
  await waitFor(() => expect(screen.getByLabelText("Allow download of a.shp")).toBeEnabled());
  fireEvent.click(screen.getByLabelText("Allow download of a.shp"));
  await waitFor(() => expect(updateFile).toHaveBeenLastCalledWith("f1", { allowDownload: true }));
  await waitFor(() => expect(screen.getByRole("button", { name: /Disable link/ })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: /Disable link/ }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("s1", { disabled: true }));
  fireEvent.change(screen.getByLabelText(/How many times it can be opened/), { target: { value: "12" } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(update).toHaveBeenLastCalledWith("s1", expect.objectContaining({ maxOpens: 12 })));
  page.unmount();

  authStorage.setUser({ id: "a1", name: "Admin", email: "a@example.com", role: "DATA_SHARING" } as any);
  show(<DataSharingPage />);
  expect(await screen.findByText("Sent by")).toBeInTheDocument();
  expect(screen.getByText("Test Employee")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Send Data/ })).toBeInTheDocument();
});

it("knows the same preview types on the page and on the server", () => {
  expect(new Set(PREVIEW_EXTENSIONS)).toEqual(SERVER_PREVIEWS);
  expect(previewKind("Plan.R2.PDF")).toBe("pdf");
  expect(previewKind("Plan.dwg")).toBeNull();
  expect(previewKind("noextension")).toBeNull();
});

it("reads the lines of a SHP file", () => {
  const view = new DataView(new ArrayBuffer(100 + 8 + 48 + 32));
  view.setInt32(0, 9994);
  view.setInt32(104, (48 + 32) / 2);
  view.setInt32(108, 3, true);
  view.setInt32(108 + 36, 1, true);
  view.setInt32(108 + 40, 2, true);
  [1, 2, 30, 40].forEach((n, i) => view.setFloat64(108 + 48 + i * 8, n, true));
  expect(parseShp(view.buffer).lines).toEqual([{ points: [1, 2, 30, 40] }]);
  expect(() => parseShp(new ArrayBuffer(10))).toThrow("not a valid SHP");
});

it("reads a DBF table with Indian names and leaves out deleted rows", () => {
  const bytes = new Uint8Array(65 + 2 * 10);
  const view = new DataView(bytes.buffer);
  view.setUint32(4, 2, true);
  view.setUint16(8, 65, true);
  view.setUint16(10, 10, true);
  bytes.set(new TextEncoder().encode("NAME"), 32);
  bytes[48] = 9;
  bytes[64] = 13;
  bytes.fill(32, 65);
  bytes.set(new TextEncoder().encode("ଗାଁ"), 66);
  bytes[75] = 42;
  expect(parseDbf(bytes.buffer, 10)).toEqual([["NAME"], ["ଗାଁ"]]);
});

it("draws DXF lines, curved corners and blocks in their place, and leaves out hidden layers", () => {
  const dxf = [
    [0, "SECTION"], [2, "TABLES"], [0, "LAYER"], [2, "OFF"], [62, -7], [0, "ENDSEC"],
    [0, "SECTION"], [2, "BLOCKS"], [0, "BLOCK"], [2, "B"], [10, 1], [20, 0], [0, "LINE"], [10, 1], [20, 0], [11, 2], [21, 0], [0, "ENDBLK"], [0, "ENDSEC"],
    [0, "SECTION"], [2, "ENTITIES"],
    [0, "LINE"], [8, "OFF"], [10, 0], [20, 0], [11, 9], [21, 9],
    [0, "INSERT"], [2, "B"], [10, 10], [20, 5], [41, 2], [42, 2], [50, 90],
    [0, "LWPOLYLINE"], [70, 0], [10, 0], [20, 0], [42, 1], [10, 2], [20, 0],
    [0, "TEXT"], [10, 3], [20, 4], [40, 2], [1, "Ch. 0+100"],
    [0, "ENDSEC"], [0, "EOF"]
  ].flat().join("\n");
  const { lines, texts } = parseDxf(dxf);
  expect(lines).toHaveLength(2);
  expect(lines[0].points.map((n) => Math.round(n * 1000) / 1000)).toEqual([10, 5, 10, 7]);
  // Half a circle from (0,0) to (2,0), going below the line.
  const ys = lines[1].points.filter((_, i) => i % 2 === 1);
  expect(Math.min(...ys)).toBeCloseTo(-1);
  expect(Math.max(...ys)).toBeCloseTo(0);
  expect(texts[0]).toMatchObject({ x: 3, y: 4, text: "Ch. 0+100" });
});
