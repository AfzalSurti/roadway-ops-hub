import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma, Role } from "@prisma/client";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { prisma } from "../prisma/client.js";
import { canPreview, CHUNK_BYTES, dataShareState, makeShareToken, OPEN_HOURS, readShareToken } from "../utils/data-share.js";
import { ApiError, badRequest, notFound } from "../utils/errors.js";

type Actor = { id: string; role: Role };

/** Not under uploads/, which anyone can read: these files leave only through a link that still works. */
const ROOT = path.resolve(process.cwd(), "shared-files");
/** Space always left free on the server for the database and the other apps. */
const KEEP_FREE_BYTES = 5 * 1024 * 1024 * 1024;

const folderOf = (shareId: string) => path.join(ROOT, shareId);
const pathOf = (file: { id: string; shareId: string }) => path.join(folderOf(file.shareId), file.id);

/** A person sees and controls what they sent; the Data Sharing admin everything. */
const mine = (actor: Actor) => (actor.role === "DATA_SHARING" ? {} : { createdById: actor.id });

const FILES = { orderBy: { srNo: "asc" } } satisfies Prisma.DataShare$filesArgs;
const SHARE = {
  files: FILES,
  createdBy: { select: { id: true, name: true, role: true } },
  shareProject: { select: { id: true, projectNumber: true, projectName: true, clientName: true } },
  opens: { orderBy: { openedAt: "desc" }, take: 1, select: { openedAt: true } }
} satisfies Prisma.DataShareInclude;

function toItem({ opens, ...share }: Prisma.DataShareGetPayload<{ include: typeof SHARE }>) {
  return { ...share, state: dataShareState(share), lastOpenedAt: opens[0]?.openedAt ?? null, token: makeShareToken("share", share.id, env.JWT_ACCESS_SECRET) };
}

async function ownShare(actor: Actor, id: string) {
  const share = await prisma.dataShare.findFirst({ where: { id, ...mine(actor) }, include: SHARE });
  if (!share) throw notFound("Link not found");
  return share;
}

async function checkSpace(bytes: number) {
  const disk = await fs.statfs(ROOT);
  if (disk.bavail * disk.bsize - bytes < KEEP_FREE_BYTES) {
    throw badRequest("The server does not have enough free space. Ask the Data Sharing admin to delete files of old links.");
  }
}

/** Why the client cannot use the link, in words for the client. */
function closed(state: ReturnType<typeof dataShareState>) {
  if (state === "UPLOADING") return badRequest("The files are still being uploaded. Please try again in a few minutes.");
  if (state === "LIMIT_REACHED") return badRequest("This link was already opened the allowed number of times. Please ask the sender for access.");
  if (state === "EXPIRED") return badRequest("This link has expired. Please ask the sender for access.");
  return badRequest("This link is not available any more. Please ask the sender for access.");
}

async function shareOfLink(token: string) {
  const id = readShareToken("share", token, env.JWT_ACCESS_SECRET);
  const share = id && (await prisma.dataShare.findUnique({ where: { id }, include: SHARE }));
  if (!share) throw badRequest("This link is not complete. Please open the full link you were sent.");
  const state = dataShareState(share);
  if (state !== "ACTIVE") throw closed(state);
  return share;
}

/** One opening of a link. It keeps working for a while, but stops at once when the link is disabled or expires. */
async function openingOf(access: string) {
  const id = readShareToken("open", access, env.JWT_ACCESS_SECRET);
  const opening = id && (await prisma.dataShareOpen.findUnique({ where: { id }, include: { share: { include: { files: FILES } } } }));
  if (!opening) throw badRequest("Please open the link again.");
  const state = dataShareState(opening.share);
  // This opening is already counted, so a used-up limit does not stop it.
  if (state !== "ACTIVE" && state !== "LIMIT_REACHED") throw closed(state);
  if (Date.now() - opening.openedAt.getTime() > OPEN_HOURS * 60 * 60 * 1000) throw badRequest("This page was open for too long. Please open the link again.");
  return opening;
}

export const dataShareService = {
  projectOptions() {
    return prisma.project.findMany({ select: { id: true, name: true, projectNumber: true }, orderBy: [{ projectNumber: "asc" }, { name: "asc" }] });
  },

  /** The projects this person saved to send again. */
  listProjects(actor: Actor) {
    return prisma.dataShareProject.findMany({ where: { createdById: actor.id }, orderBy: { createdAt: "desc" } });
  },

  async createProject(actor: Actor, input: { projectId?: string | null; projectNumber: string; projectName: string; clientName: string }) {
    const project = input.projectId ? await prisma.project.findUnique({ where: { id: input.projectId }, select: { name: true, projectNumber: true } }) : null;
    if (input.projectId && !project) throw notFound("Project not found");
    return prisma.dataShareProject.create({
      data: {
        projectId: input.projectId || null,
        projectNumber: project ? (project.projectNumber ?? "") : input.projectNumber,
        projectName: project ? project.name : input.projectName,
        clientName: input.clientName,
        createdById: actor.id
      }
    });
  },

  async list(actor: Actor) {
    return (await prisma.dataShare.findMany({ where: mine(actor), include: SHARE, orderBy: { createdAt: "desc" } })).map(toItem);
  },

  async opens(actor: Actor, id: string) {
    await ownShare(actor, id);
    return prisma.dataShareOpen.findMany({ where: { shareId: id }, orderBy: { openedAt: "desc" } });
  },

  /** Makes the link with empty files; the pieces of each file follow, and then the link works. */
  async create(
    actor: Actor,
    projectId: string,
    input: { description: string; expiresAt: string; maxOpens: number | null; files: Array<{ name: string; size: number; allowDownload: boolean }> }
  ) {
    const project = await prisma.dataShareProject.findFirst({ where: { id: projectId, createdById: actor.id }, select: { id: true } });
    if (!project) throw notFound("Project not found");
    if (new Date(input.expiresAt) <= new Date()) throw badRequest("The expiry must be later than now");
    await fs.mkdir(ROOT, { recursive: true });
    await checkSpace(input.files.reduce((sum, f) => sum + f.size, 0));

    const share = await prisma.dataShare.create({
      data: {
        dataShareProjectId: project.id,
        description: input.description,
        expiresAt: new Date(input.expiresAt),
        maxOpens: input.maxOpens,
        createdById: actor.id,
        files: { create: input.files.map((f, i) => ({ srNo: i + 1, name: f.name, size: f.size, allowDownload: f.allowDownload })) }
      },
      include: SHARE
    });
    await fs.mkdir(folderOf(share.id), { recursive: true });
    await Promise.all(share.files.map((f) => fs.writeFile(pathOf(f), "")));
    return toItem(share);
  },

  /** Saves one piece of a file. A piece sent twice (its answer was lost) is not saved twice. */
  async addChunk(actor: Actor, fileId: string, offset: number, data: Buffer) {
    const file = await prisma.dataShareFile.findFirst({ where: { id: fileId, share: { createdById: actor.id, filesDeletedAt: null } } });
    if (!file) throw notFound("File not found");
    if (offset !== file.received) return { received: file.received };
    if (!data.length || data.length > CHUNK_BYTES || offset + data.length > file.size) throw badRequest("The file changed while it was uploading. Please send it again.");
    const handle = await fs.open(pathOf(file), "r+");
    try {
      await handle.write(data, 0, data.length, offset);
    } finally {
      await handle.close();
    }
    const saved = await prisma.dataShareFile.updateMany({ where: { id: file.id, received: offset }, data: { received: offset + data.length } });
    if (!saved.count) throw new ApiError(409, "CONFLICT", "This file is already being uploaded");
    return { received: offset + data.length };
  },

  async update(actor: Actor, id: string, input: { expiresAt?: string; maxOpens?: number | null; disabled?: boolean }) {
    const share = await ownShare(actor, id);
    if (share.filesDeletedAt) throw badRequest("The files of this link were deleted. Send them again with a new link.");
    const updated = await prisma.dataShare.update({
      where: { id },
      data: {
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined,
        maxOpens: input.maxOpens,
        disabledAt: input.disabled === undefined ? undefined : input.disabled ? (share.disabledAt ?? new Date()) : null
      },
      include: SHARE
    });
    return toItem(updated);
  },

  /** The sender can rename a file, or let the client download it, at any time. */
  async updateFile(actor: Actor, fileId: string, input: { name?: string; allowDownload?: boolean }) {
    const file = await prisma.dataShareFile.findFirst({ where: { id: fileId, share: { ...mine(actor), filesDeletedAt: null } } });
    if (!file) throw notFound("File not found");
    return prisma.dataShareFile.update({ where: { id: file.id }, data: { name: input.name, allowDownload: input.allowDownload } });
  },

  /** Frees the space: the files go, the record of who sent and opened what stays. A half-uploaded link goes completely. */
  async removeFiles(actor: Actor, id: string) {
    const share = await ownShare(actor, id);
    if (dataShareState(share) === "UPLOADING") await prisma.dataShare.delete({ where: { id } });
    else await prisma.dataShare.update({ where: { id }, data: { filesDeletedAt: share.filesDeletedAt ?? new Date() } });
    await fs.rm(folderOf(id), { recursive: true, force: true });
    return { deleted: true };
  },

  /** What the client sees before opening: not counted yet. */
  async viewLink(token: string) {
    const share = await shareOfLink(token);
    return {
      projectNumber: share.shareProject.projectNumber,
      projectName: share.shareProject.projectName,
      clientName: share.shareProject.clientName,
      description: share.description,
      senderName: share.createdBy.name,
      sentAt: share.createdAt,
      expiresAt: share.expiresAt,
      opensLeft: share.maxOpens === null ? null : share.maxOpens - share.openCount,
      fileCount: share.files.length,
      totalSize: share.files.reduce((sum, f) => sum + f.size, 0)
    };
  },

  /** The client opens the files: counted against the limit and recorded. */
  async open(token: string, visitor: { ip: string; device: string }) {
    const share = await shareOfLink(token);
    const opening = await prisma.$transaction(async (tx) => {
      // Counted only while below the limit, so two people at the same moment cannot pass it.
      const counted = await tx.dataShare.updateMany({
        where: { id: share.id, ...(share.maxOpens === null ? {} : { openCount: { lt: share.maxOpens } }) },
        data: { openCount: { increment: 1 } }
      });
      if (!counted.count) throw closed("LIMIT_REACHED");
      return tx.dataShareOpen.create({ data: { shareId: share.id, ip: visitor.ip, device: visitor.device.slice(0, 300) } });
    });
    return { access: makeShareToken("open", opening.id, env.JWT_ACCESS_SECRET) };
  },

  /** Asked while the page is open: tells how long it was open, and stops the page when the link stops. */
  async seen(access: string) {
    const opening = await openingOf(access);
    await prisma.dataShareOpen.update({ where: { id: opening.id }, data: { lastSeenAt: new Date() } });
    return { files: opening.share.files.map(({ id, name, size, allowDownload }) => ({ id, name, size, allowDownload })) };
  },

  /** The bytes of a file: to show it on our page, or to download it where the sender allowed that. */
  async readFile(access: string, fileId: string, purpose: "preview" | "download") {
    const opening = await openingOf(access);
    const file = opening.share.files.find((f) => f.id === fileId);
    if (!file) throw notFound("File not found");
    if (purpose === "download" && !file.allowDownload) throw badRequest("The sender has not allowed download of this file.");
    if (purpose === "preview" && !canPreview(file.name)) throw badRequest("This type of file cannot be previewed.");
    const location = pathOf(file);
    await fs.access(location).catch(() => {
      logger.error({ fileId }, "A shared file is missing on the disk");
      throw notFound("This file is missing. Please tell the sender.");
    });
    await prisma.dataShareOpen.update({ where: { id: opening.id }, data: { lastSeenAt: new Date(), [purpose === "preview" ? "previews" : "downloads"]: { push: file.name } } });
    return { location, name: file.name };
  }
};
