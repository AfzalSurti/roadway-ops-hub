/* eslint-disable @typescript-eslint/no-explicit-any -- fixtures carry only the fields read */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { dataShareState, makeShareToken, readShareToken } from "../../../backend/src/utils/data-share";
import { dataShareProjectSchema, dataShareSchema, dataShareUpdateSchema } from "../../../backend/src/validators/data-share.validator";
import ClientSharePage from "@/components/data-sharing/ClientSharePage";
import DataSharingPage from "@/components/data-sharing/DataSharingPage";
import { api, authStorage } from "@/lib/api";
import { AuthProvider } from "@/lib/auth";
import { CHUNK_BYTES, openDuration, uploadShareFiles } from "@/lib/data-share";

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
  files: [{ id: "f1", name: "a.shp", size: 10, received: 10 }],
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

it("counts an opening only when the client presses Open, and not again on refresh", async () => {
  vi.spyOn(api, "getDataShareLink").mockResolvedValue({ projectNumber: "TEST01", projectName: "Test Road", clientName: "", description: "Survey drawings", senderName: "Test Employee", sentAt: later.toISOString(), expiresAt: later.toISOString(), opensLeft: 3, fileCount: 1, totalSize: 10 });
  const open = vi.spyOn(api, "openDataShareLink").mockResolvedValue({ access: "o1.secret" });
  vi.spyOn(api, "dataShareSeen").mockResolvedValue({ files: [{ id: "f1", name: "a.shp", size: 10 }] });

  const page = show(<ClientSharePage />, "/share#s1.secret");
  const button = await screen.findByRole("button", { name: /Open 1 file/ });
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(await screen.findByRole("button", { name: "Download a.shp" })).toBeInTheDocument();
  page.unmount();

  show(<ClientSharePage />, "/share#s1.secret");
  expect(await screen.findByRole("button", { name: "Download a.shp" })).toBeInTheDocument();
  expect(open).toHaveBeenCalledTimes(1);
});

it("lets the sender disable a link and give it more openings; the admin sees who sent it but sends nothing", async () => {
  vi.spyOn(api, "getDataShares").mockResolvedValue([share()]);
  vi.spyOn(api, "getDataShareOpens").mockResolvedValue([]);
  const update = vi.spyOn(api, "updateDataShare").mockResolvedValue(share());
  authStorage.setSession({ accessToken: "a", refreshToken: "r", user: { id: "u1", name: "Test Employee", email: "e@example.com", role: "EMPLOYEE" } as any });

  const page = show(<DataSharingPage />);
  expect(await screen.findByRole("button", { name: /Send Data/ })).toBeInTheDocument();
  expect(screen.queryByText("Sent by")).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "TEST01" }));
  fireEvent.click(await screen.findByRole("button", { name: /Disable link/ }));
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
  expect(screen.queryByRole("button", { name: /Send Data/ })).not.toBeInTheDocument();
});
