export type DataShareState = "ACTIVE" | "UPLOADING" | "DISABLED" | "EXPIRED" | "LIMIT_REACHED" | "FILES_DELETED";

/** A project saved by a person, used again for every link. */
export type DataShareProject = {
  id: string;
  projectId: string | null;
  projectNumber: string;
  projectName: string;
  clientName: string;
};

export type DataShareProjectInput = Omit<DataShareProject, "id">;

export type DataShareFile = { id: string; name: string; size: number; received: number; allowDownload: boolean };

export type DataShareItem = {
  id: string;
  state: DataShareState;
  description: string;
  expiresAt: string;
  maxOpens: number | null;
  openCount: number;
  lastOpenedAt: string | null;
  disabledAt: string | null;
  createdAt: string;
  /** The secret part of the client's link. */
  token: string;
  shareProject: Omit<DataShareProject, "projectId">;
  createdBy: { id: string; name: string; role: string };
  files: DataShareFile[];
};

export type DataShareInput = {
  description: string;
  expiresAt: string;
  maxOpens: number | null;
  files: Array<{ name: string; size: number; allowDownload: boolean }>;
};

export type DataShareOpening = { id: string; openedAt: string; lastSeenAt: string; ip: string; device: string; previews: string[]; downloads: string[] };

/** What the client sees before opening the files. */
export type DataShareLinkView = {
  projectNumber: string;
  projectName: string;
  clientName: string;
  description: string;
  senderName: string;
  sentAt: string;
  expiresAt: string;
  opensLeft: number | null;
  fileCount: number;
  totalSize: number;
};

export const STATE_LABEL: Record<DataShareState, string> = {
  ACTIVE: "Active",
  UPLOADING: "Upload not finished",
  DISABLED: "Disabled",
  EXPIRED: "Expired",
  LIMIT_REACHED: "Open limit reached",
  FILES_DELETED: "Files deleted"
};

export const MAX_FILE_BYTES = 500 * 1024 * 1024;
export const MAX_SHARE_BYTES = 2 * 1024 * 1024 * 1024;
/** The server takes a file in pieces, so a big file never meets its upload limit. */
export const CHUNK_BYTES = 10 * 1024 * 1024;

export const shareUrl = (token: string, site = window.location.origin) => `${site}/share#${token}`;

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** How long the client kept the page open. */
export function openDuration(open: Pick<DataShareOpening, "openedAt" | "lastSeenAt">) {
  const seconds = Math.max(0, Math.round((new Date(open.lastSeenAt).getTime() - new Date(open.openedAt).getTime()) / 1000));
  if (seconds < 60) return "Less than 1 min";
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** "Chrome on Windows" from the browser's own description. */
export function deviceName(userAgent: string) {
  const browser = /Edg/.test(userAgent) ? "Edge" : /OPR/.test(userAgent) ? "Opera" : /Chrome|CriOS/.test(userAgent) ? "Chrome" : /Firefox|FxiOS/.test(userAgent) ? "Firefox" : /Safari/.test(userAgent) ? "Safari" : "Browser";
  const system = /Android/.test(userAgent) ? "Android" : /iPhone|iPad/.test(userAgent) ? "iPhone / iPad" : /Windows/.test(userAgent) ? "Windows" : /Mac OS/.test(userAgent) ? "Mac" : /Linux/.test(userAgent) ? "Linux" : "";
  return system ? `${browser} on ${system}` : browser;
}

/** A date for a date-and-time box, in this computer's own time. */
export function toLocalInput(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

type SendChunk = (fileId: string, offset: number, chunk: Blob) => Promise<{ received: number }>;

/** Uploads the files piece by piece. A piece that fails is tried again; the server says where to go on from. */
export async function uploadShareFiles(share: DataShareItem, files: File[], sendChunk: SendChunk, onProgress: (sentBytes: number) => void, waitMs = 1500) {
  let done = 0;
  for (const [i, target] of share.files.entries()) {
    const file = files[i];
    let offset = target.received;
    let failures = 0;
    while (offset < file.size) {
      try {
        offset = (await sendChunk(target.id, offset, file.slice(offset, offset + CHUNK_BYTES))).received;
        failures = 0;
        onProgress(done + offset);
      } catch (error) {
        if (++failures >= 4) throw error;
        await new Promise((resolve) => setTimeout(resolve, waitMs * failures));
      }
    }
    done += file.size;
    onProgress(done);
  }
}
