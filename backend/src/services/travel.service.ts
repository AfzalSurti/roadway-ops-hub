import { Prisma, type Role, type TravelAction } from "@prisma/client";
import { prisma } from "../prisma/client.js";
import { badRequest, forbidden, notFound } from "../utils/errors.js";
import { nextTravelStatus } from "../utils/travel-workflow.js";
import { auditService } from "./audit.service.js";
import { notificationService } from "./notification.service.js";

type Actor = { id: string; role: Role };

type RequestInput = {
  fromPlace: string;
  toPlace: string;
  journeyDate: string;
  journeyTime: "MORNING" | "EVENING";
  persons: number;
  mode: "FLIGHT" | "TRAIN" | "BUS" | "CAB" | "HOTEL";
  bookingFor: string;
  projectNumber: string;
  purpose: string;
  isUrgent: boolean;
  passengers: Array<{ name: string; department: string; age?: number | null; gender: string; travelClass: string; mobile: string }>;
  submit: boolean;
};

type ActionInput = {
  action: TravelAction;
  remarks?: string;
  options?: Array<{ mode: RequestInput["mode"]; title: string; details: string; amount: number; link: string }>;
  optionId?: string;
};

const PERSON = { select: { id: true, name: true, email: true, designation: true, department: true, contactNumber: true, employeeCode: true } };

const DETAIL = {
  employee: PERSON,
  coordinator: { select: { id: true, name: true, designation: true } },
  passengers: { orderBy: { srNo: "asc" } },
  approvals: { orderBy: { createdAt: "asc" }, include: { actor: { select: { id: true, name: true, designation: true } } } },
  booking: { include: { bookedBy: { select: { id: true, name: true, designation: true } } } },
  attachments: { orderBy: { createdAt: "asc" } },
  options: { orderBy: { srNo: "asc" } }
} satisfies Prisma.TravelRequestInclude;

/** Which requests a person may see: their own, their employees' (a coordinator also has their own), or (Travel Desk and HOD) every submitted one. */
function visibleTo(actor: Actor): Prisma.TravelRequestWhereInput {
  if (actor.role === "EMPLOYEE") return { employeeId: actor.id };
  if (actor.role === "COORDINATOR") return { OR: [{ coordinatorId: actor.id }, { employeeId: actor.id }] };
  if (actor.role === "PMO" || actor.role === "HOD") return { status: { not: "DRAFT" } };
  return { id: "-" };
}

const dateOnly = (value: string) => new Date(`${value}T00:00:00.000Z`);

async function usersWithRole(role: Role) {
  const users = await prisma.user.findMany({ where: { role, isActive: true }, select: { id: true } });
  return users.map((u) => u.id);
}

async function notify(userIds: Array<string | null | undefined>, exceptId: string, title: string, message: string, requestId: string) {
  await notificationService.notifyUsers({
    userIds: userIds.filter((id): id is string => Boolean(id) && id !== exceptId),
    title,
    message,
    entityType: "TravelRequest",
    entityId: requestId
  });
}

/** TRV-2026-0001: the next number for the year it is sent in. */
async function nextRequestNo(tx: Prisma.TransactionClient, year: number) {
  const prefix = `TRV-${year}-`;
  const last = await tx.travelRequest.findFirst({
    where: { requestNo: { startsWith: prefix } },
    orderBy: { requestNo: "desc" },
    select: { requestNo: true }
  });
  const n = last?.requestNo ? Number(last.requestNo.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(4, "0")}`;
}

function checkPassengers(input: RequestInput) {
  if (input.passengers.length > input.persons) {
    throw badRequest(`There are ${input.passengers.length} passengers but No. of Persons is ${input.persons}`);
  }
}

function requestData(input: RequestInput) {
  return {
    fromPlace: input.fromPlace,
    toPlace: input.toPlace,
    journeyDate: dateOnly(input.journeyDate),
    journeyTime: input.journeyTime,
    persons: input.persons,
    mode: input.mode,
    bookingFor: input.bookingFor,
    projectNumber: input.projectNumber,
    purpose: input.purpose,
    isUrgent: input.isUrgent
  };
}

const passengerRows = (input: RequestInput) =>
  input.passengers.map((p, i) => ({
    srNo: i + 1,
    name: p.name,
    department: p.department,
    age: p.age ?? null,
    gender: p.gender,
    travelClass: p.travelClass,
    mobile: p.mobile
  }));

/** Sends a draft (or a request sent back for changes) to the employee's coordinator; a coordinator's own goes to the Travel Desk. Retries if two get the same number. */
async function submit(actor: Actor, requestId: string) {
  const employee = await prisma.user.findUnique({
    where: { id: actor.id },
    select: { name: true, travelCoordinatorId: true, travelCoordinator: { select: { isActive: true } } }
  });
  const direct = actor.role === "COORDINATOR";
  if (!employee || (!direct && (!employee.travelCoordinatorId || !employee.travelCoordinator?.isActive))) {
    throw badRequest("You have no coordinator yet. Ask the Travel Desk to assign one, then send the request.");
  }
  const coordinatorId = direct ? null : employee.travelCoordinatorId;
  const toStatus = direct ? "PENDING_ADMIN" : "PENDING_COORDINATOR";

  for (let attempt = 0; ; attempt++) {
    try {
      const updated = await prisma.$transaction(async (tx) => {
        const current = await tx.travelRequest.findUniqueOrThrow({ where: { id: requestId }, select: { status: true, requestNo: true } });
        if (current.status !== "DRAFT" && current.status !== "CHANGES_REQUESTED") throw badRequest("This request has already been sent");
        const requestNo = current.requestNo ?? (await nextRequestNo(tx, new Date().getFullYear()));
        await tx.travelApproval.create({
          data: {
            travelRequestId: requestId,
            actorId: actor.id,
            actorRole: actor.role,
            action: "SUBMITTED",
            fromStatus: current.status,
            toStatus,
            remarks: current.status === "CHANGES_REQUESTED" ? "Sent again after the changes" : null
          }
        });
        return tx.travelRequest.update({
          where: { id: requestId },
          data: { status: toStatus, requestNo, coordinatorId, submittedAt: new Date() },
          select: { id: true, requestNo: true }
        });
      });
      void auditService.log({ action: "STATUS_CHANGED", actorId: actor.id, entityType: "TravelRequest", entityId: requestId, meta: { action: "SUBMITTED" } });
      await notify(direct ? await usersWithRole("PMO") : [coordinatorId], actor.id, "Travel request to review", `${employee.name} sent travel request ${updated.requestNo}.`, requestId);
      return updated;
    } catch (error) {
      const duplicate = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
      if (!duplicate || attempt >= 4) throw error;
    }
  }
}

export const travelService = {
  list(actor: Actor) {
    return prisma.travelRequest.findMany({
      where: visibleTo(actor),
      include: {
        employee: { select: { id: true, name: true, department: true, designation: true } },
        coordinator: { select: { id: true, name: true } },
        booking: { select: { pnrNo: true, amount: true, bookingDate: true } },
        _count: { select: { passengers: true, attachments: true } }
      },
      orderBy: [{ updatedAt: "desc" }]
    });
  },

  async get(actor: Actor, id: string) {
    const request = await prisma.travelRequest.findFirst({ where: { AND: [{ id }, visibleTo(actor)] }, include: DETAIL });
    if (!request) throw notFound("Travel request not found");
    if (actor.role === "PMO" || actor.role === "HOD") return request;
    // The options, and a rejection the HOD sent back to the Travel Desk, stay between those two.
    return {
      ...request,
      options: [],
      approvals: request.approvals.filter((a) => !(a.actorRole === "HOD" && a.action === "REJECTED" && a.toStatus === "PENDING_ADMIN"))
    };
  },

  /** An employee writes a request; with `submit` it goes to their coordinator straight away. */
  async create(actor: Actor, input: RequestInput) {
    checkPassengers(input);
    const created = await prisma.travelRequest.create({
      data: { ...requestData(input), employeeId: actor.id, passengers: { create: passengerRows(input) } },
      select: { id: true }
    });
    if (input.submit) await submit(actor, created.id);
    return this.get(actor, created.id);
  },

  /** Only a draft, or a request sent back for changes, can be changed — by its employee. */
  async update(actor: Actor, id: string, input: RequestInput) {
    const request = await prisma.travelRequest.findUnique({ where: { id }, select: { employeeId: true, status: true } });
    if (!request || request.employeeId !== actor.id) throw notFound("Travel request not found");
    if (request.status !== "DRAFT" && request.status !== "CHANGES_REQUESTED") {
      throw badRequest("This request is with the reviewers and cannot be changed now");
    }
    checkPassengers(input);
    await prisma.$transaction([
      prisma.travelPassenger.deleteMany({ where: { travelRequestId: id } }),
      prisma.travelRequest.update({ where: { id }, data: { ...requestData(input), passengers: { create: passengerRows(input) } } })
    ]);
    if (input.submit) await submit(actor, id);
    return this.get(actor, id);
  },

  /** Forward, approve, reject, send back for changes or cancel — whatever this role may do at this step. */
  async act(actor: Actor, id: string, { action, remarks, options, optionId }: ActionInput) {
    const request = await this.get(actor, id);
    // A coordinator may do to their own request what an employee may.
    const role = actor.role === "COORDINATOR" && request.employeeId === actor.id ? "EMPLOYEE" : actor.role;
    const to = nextTravelStatus(role, request.status, action);
    if (!to) throw forbidden("You cannot do this to the request at this step");

    // The Travel Desk gives the HOD options to choose from; the HOD approves one of them.
    const givesOptions = to === "PENDING_HOD";
    if (givesOptions && !options?.length) throw badRequest("Add at least one option for the HOD to choose from");
    const chosen = to === "APPROVED" ? request.options.find((o) => o.id === optionId) : undefined;
    if (to === "APPROVED" && request.options.length > 0 && !chosen) throw badRequest("Select one of the options");

    await prisma.$transaction([
      ...(givesOptions
        ? [
            prisma.travelOption.deleteMany({ where: { travelRequestId: id } }),
            prisma.travelOption.createMany({ data: options!.map((o, i) => ({ ...o, travelRequestId: id, srNo: i + 1 })) })
          ]
        : []),
      ...(chosen ? [prisma.travelOption.update({ where: { id: chosen.id }, data: { isSelected: true } })] : []),
      prisma.travelApproval.create({
        data: { travelRequestId: id, actorId: actor.id, actorRole: actor.role, action, fromStatus: request.status, toStatus: to, remarks: remarks || null }
      }),
      prisma.travelRequest.update({ where: { id }, data: { status: to } })
    ]);
    void auditService.log({ action: "STATUS_CHANGED", actorId: actor.id, entityType: "TravelRequest", entityId: id, meta: { action, from: request.status, to } });

    const no = request.requestNo ?? "";
    const employeeId = request.employeeId;
    const coordinatorId = request.coordinatorId;
    if (to === "PENDING_ADMIN" && actor.role === "HOD") {
      await notify(await usersWithRole("PMO"), actor.id, "Travel request rejected by the HOD", `The HOD rejected travel request ${no}: ${remarks}`, id);
    } else if (to === "PENDING_ADMIN") {
      await notify([...(await usersWithRole("PMO"))], actor.id, "Travel request to approve", `Travel request ${no} was forwarded by the coordinator.`, id);
      await notify([employeeId], actor.id, "Travel request forwarded", `Your travel request ${no} was forwarded to the Travel Desk.`, id);
    } else if (to === "PENDING_HOD") {
      await notify([...(await usersWithRole("HOD"))], actor.id, "Travel request to approve", `Travel request ${no}: choose one of the ${options!.length} option(s) and approve.`, id);
      await notify([employeeId, coordinatorId], actor.id, "Travel request approved by the Travel Desk", `Travel request ${no} is now with the HOD.`, id);
    } else if (to === "APPROVED") {
      await notify([...(await usersWithRole("PMO"))], actor.id, "Travel request to book", `The HOD approved travel request ${no}${chosen ? ` with option ${chosen.srNo} (${chosen.title})` : ""}${remarks ? `: ${remarks}` : ""}. Book the ticket.`, id);
      await notify([employeeId, coordinatorId], actor.id, "Travel request approved by the HOD", `Travel request ${no} is approved; the Travel Desk will book it.`, id);
    } else {
      const what = to === "REJECTED" ? "rejected" : to === "CHANGES_REQUESTED" ? "sent back for changes" : "cancelled";
      const desk = request.status === "PENDING_COORDINATOR" || request.status === "DRAFT" ? [] : await usersWithRole("PMO");
      await notify([employeeId, coordinatorId, ...desk], actor.id, `Travel request ${what}`, `Travel request ${no} was ${what}${remarks ? `: ${remarks}` : "."}`, id);
    }
    return this.get(actor, id);
  },

  /** The Travel Desk books an approved request: booking details and tickets. Saving again updates them. */
  async book(
    actor: Actor,
    id: string,
    input: { bookingDate: string; pnrNo: string; amount: number; ticketSentTo: string; bookingNo: string; attachmentIds: string[] }
  ) {
    const request = await this.get(actor, id);
    if (request.status !== "APPROVED" && request.status !== "BOOKED") {
      throw badRequest("Only a request approved by the HOD can be booked");
    }
    const linked = new Set(request.attachments.map((a) => a.attachmentId));
    const files = await prisma.attachment.findMany({
      where: { id: { in: input.attachmentIds.filter((a) => !linked.has(a)) } },
      select: { id: true, originalName: true, mimeType: true, url: true }
    });

    const booking = {
      bookingDate: dateOnly(input.bookingDate),
      pnrNo: input.pnrNo,
      amount: input.amount,
      ticketSentTo: input.ticketSentTo,
      bookingNo: input.bookingNo,
      bookedById: actor.id
    };
    await prisma.$transaction([
      prisma.travelBooking.upsert({ where: { travelRequestId: id }, create: { travelRequestId: id, ...booking }, update: booking }),
      prisma.travelAttachment.createMany({
        data: files.map((f) => ({ travelRequestId: id, attachmentId: f.id, fileName: f.originalName, mimeType: f.mimeType, url: f.url }))
      }),
      prisma.travelApproval.create({
        data: {
          travelRequestId: id,
          actorId: actor.id,
          actorRole: actor.role,
          action: "BOOKED",
          fromStatus: request.status,
          toStatus: "BOOKED",
          remarks: request.status === "BOOKED" ? "Booking details updated" : null
        }
      }),
      prisma.travelRequest.update({ where: { id }, data: { status: "BOOKED" } })
    ]);
    void auditService.log({ action: "STATUS_CHANGED", actorId: actor.id, entityType: "TravelRequest", entityId: id, meta: { action: "BOOKED" } });
    await notify(
      [request.employeeId, request.coordinatorId],
      actor.id,
      "Ticket booked",
      `Travel request ${request.requestNo ?? ""} is booked${files.length || linked.size ? "; the ticket is ready to download" : ""}.`,
      id
    );
    return this.get(actor, id);
  },

  /** The Travel Desk takes a wrong ticket file off a request. */
  async removeAttachment(actor: Actor, id: string, travelAttachmentId: string) {
    await this.get(actor, id);
    const removed = await prisma.travelAttachment.deleteMany({ where: { id: travelAttachmentId, travelRequestId: id } });
    if (!removed.count) throw notFound("Ticket not found");
    return this.get(actor, id);
  }
};

