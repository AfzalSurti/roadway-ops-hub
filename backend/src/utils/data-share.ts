import { createHmac, timingSafeEqual } from "node:crypto";

/** Largest file, and largest total of one link. */
export const MAX_FILE_BYTES = 500 * 1024 * 1024;
export const MAX_SHARE_BYTES = 2 * 1024 * 1024 * 1024;
/** A file is uploaded in pieces of at most this size. */
export const CHUNK_BYTES = 10 * 1024 * 1024;
/** File types our page can show; only these are sent for a preview. The page keeps the same list. */
export const PREVIEW_EXTENSIONS = new Set(
  "pdf jpg jpeg png gif webp bmp svg tif tiff docx xlsx xls xlsm ods csv dbf pptx dxf shp html htm txt prj cpg json geojson xml kml gml log mp4 webm".split(" ")
);
export const canPreview = (name: string) => PREVIEW_EXTENSIONS.has(name.slice(name.lastIndexOf(".") + 1).toLowerCase());
/** How long the client can see the files after opening the link. */
export const OPEN_HOURS = 2;

export type DataShareState = "ACTIVE" | "UPLOADING" | "DISABLED" | "EXPIRED" | "LIMIT_REACHED" | "FILES_DELETED";

type ShareLike = {
  expiresAt: Date;
  maxOpens: number | null;
  openCount: number;
  disabledAt: Date | null;
  filesDeletedAt: Date | null;
  files: Array<{ size: number; received: number }>;
};

export function dataShareState(share: ShareLike, now = new Date()): DataShareState {
  if (share.filesDeletedAt) return "FILES_DELETED";
  if (share.files.some((f) => f.received < f.size)) return "UPLOADING";
  if (share.disabledAt) return "DISABLED";
  if (share.expiresAt <= now) return "EXPIRED";
  if (share.maxOpens !== null && share.openCount >= share.maxOpens) return "LIMIT_REACHED";
  return "ACTIVE";
}

type TokenKind = "share" | "open";

const sign = (kind: TokenKind, id: string, secret: string) => createHmac("sha256", secret).update(`data-share:${kind}:${id}`).digest("base64url");

/** The secret part of a client's link ("share"), or of one opening of it ("open"). Nothing has to be stored. */
export const makeShareToken = (kind: TokenKind, id: string, secret: string) => `${id}.${sign(kind, id, secret)}`;

/** The id a token was made for, or null when it was not made by us. */
export function readShareToken(kind: TokenKind, token: string, secret: string) {
  const [id, signature, ...rest] = token.split(".");
  if (!id || !signature || rest.length) return null;
  const given = Buffer.from(signature);
  const expected = Buffer.from(sign(kind, id, secret));
  return given.length === expected.length && timingSafeEqual(given, expected) ? id : null;
}
