import { z } from "zod";
import { MAX_FILE_BYTES, MAX_SHARE_BYTES } from "../utils/data-share.js";

const text = (max: number) => z.string().trim().max(max);

export const dataShareProjectSchema = z
  .object({
    /** One of our projects; empty when the number and name are typed by hand. */
    projectId: z.string().min(1).nullable().optional(),
    projectNumber: text(60).default(""),
    projectName: text(500).default(""),
    clientName: text(200).default("")
  })
  .refine((v) => v.projectId || (v.projectNumber && v.projectName), { message: "Select a project, or enter its number and name" });

const expiresAt = z.string().datetime({ message: "Choose when the link expires" });
/** null = no limit. */
const maxOpens = z.number().int().min(1).max(100000).nullable();

const fileName = z.string().trim().min(1, "Enter the file name").max(255);

export const dataShareSchema = z.object({
  description: text(2000).min(1, "Write what this data is for"),
  expiresAt,
  maxOpens,
  files: z
    .array(z.object({ name: fileName, allowDownload: z.boolean().default(false), size: z.number().int().min(0).max(MAX_FILE_BYTES, "A file can be up to 500 MB") }))
    .min(1, "Add at least one file")
    .max(100, "Up to 100 files in one link")
    .refine((files) => files.reduce((sum, f) => sum + f.size, 0) <= MAX_SHARE_BYTES, "One link can carry up to 2 GB")
});

export const dataShareUpdateSchema = z.object({
  expiresAt: expiresAt.optional(),
  maxOpens: maxOpens.optional(),
  disabled: z.boolean().optional()
});

export const dataShareFileUpdateSchema = z.object({ name: fileName.optional(), allowDownload: z.boolean().optional() });

const token = z.string().min(1).max(200);
export const dataShareLinkSchema = z.object({ token });
export const dataShareAccessSchema = z.object({ access: token });
export const dataShareFileSchema = z.object({ access: token, fileId: z.string().min(1).max(100), purpose: z.enum(["preview", "download"]) });
