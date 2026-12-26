import { createHmac, timingSafeEqual } from "node:crypto";

/** How long an approval link works after the request is sent to the HOD. */
export const APPROVAL_LINK_DAYS = 7;

const sign = (body: string, secret: string) => createHmac("sha256", secret).update(`travel-approval:${body}`).digest("base64url");

/**
 * The secret part of an HOD's approval link. It names one "sent to the HOD" step and one HOD, so it stops
 * working once that is answered or sent again, and nothing has to be stored.
 */
export function makeApprovalToken(approvalId: string, hodId: string, secret: string) {
  const body = `${approvalId}.${hodId}`;
  return `${body}.${sign(body, secret)}`;
}

/** The step and HOD a token was made for, or null when it was not made by us. */
export function readApprovalToken(token: string, secret: string) {
  const [approvalId, hodId, signature, ...rest] = token.split(".");
  if (!approvalId || !hodId || !signature || rest.length) return null;
  const given = Buffer.from(signature);
  const expected = Buffer.from(sign(`${approvalId}.${hodId}`, secret));
  return given.length === expected.length && timingSafeEqual(given, expected) ? { approvalId, hodId } : null;
}

export function approvalLinkExpired(sentAt: Date, now = new Date()) {
  return now.getTime() - sentAt.getTime() > APPROVAL_LINK_DAYS * 24 * 60 * 60 * 1000;
}
