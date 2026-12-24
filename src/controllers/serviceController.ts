import type { NextFunction, Request, Response } from "express";
import { ObjectId } from "mongodb";
import { getServicesCollection, getUserCollection } from "../config/db.js";
import {
  SERVICE_CATEGORIES,
  type Service,
  type ServiceCategory,
  type ServiceMode,
} from "../types/models.js";

const SERVICE_MODES: ServiceMode[] = ["onsite", "pickup", "remote"];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseObjectId(id: string): ObjectId | null {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

/** Attach each service's owning technician plan ('free' | 'pro'). */
async function attachTechnicianPlans(services: Service[]): Promise<Service[]> {
  if (services.length === 0) return services;
  const emails = [...new Set(services.map((s) => s.technicianEmail).filter(Boolean))] as string[];
  const users = await getUserCollection()
    .find({ email: { $in: emails } })
    .toArray();
  const planByEmail = new Map(users.map((u) => [u.email, u.plan ?? "free"]));
  return services.map((s) => ({ ...s, technicianPlan: planByEmail.get(s.technicianEmail) ?? "free" }));
}

/** Attach the owning technician's plan to a single service. */
async function attachTechnicianPlan(service: Service): Promise<Service> {
  if (!service.technicianEmail) return service;
  const user = await getUserCollection().findOne({ email: service.technicianEmail });
  return { ...service, technicianPlan: user?.plan ?? "free" };
}

/** GET /api/services — public, approved + available only, MongoDB search/filter/sort. */
export async function getServices(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const filter: Record<string, unknown> = {
      approvalStatus: "approved",
      isAvailable: true,
    };

    const { search, category, serviceMode, sort, limit, skip } = req.query;
    if (typeof search === "string" && search.trim()) {
      const regex = new RegExp(escapeRegExp(search.trim()), "i");
      filter.$or = [{ title: regex }, { category: regex }];
    }
    if (typeof category === "string" && category.trim()) {
      filter.category = category;
    }
    if (typeof serviceMode === "string" && SERVICE_MODES.includes(serviceMode as ServiceMode)) {
      filter.serviceMode = serviceMode;
    }

    const sortMap: Record<string, Record<string, 1 | -1>> = {
      price_asc: { basePrice: 1 },
      price_desc: { basePrice: -1 },
      newest: { createdAt: -1 },
    };
    const sortOption = typeof sort === "string" ? sortMap[sort] : undefined;

    let cursor = getServicesCollection()
      .find(filter)
      .sort(sortOption ?? { createdAt: -1 });

    const parsedSkip = Number(skip);
    if (Number.isInteger(parsedSkip) && parsedSkip >= 0) {
      cursor = cursor.skip(parsedSkip);
    }

    const parsedLimit = Number(limit);
    if (Number.isInteger(parsedLimit) && parsedLimit > 0) {
      cursor = cursor.limit(Math.min(parsedLimit, 100));
    }

    const services = await cursor.toArray();
    res.status(200).json({ success: true, data: await attachTechnicianPlans(services) });
  } catch (err) {
    next(err);
  }
}

/** GET /api/services/:id — public details + technician summary. 404 unless approved & available. */
export async function getServiceById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const objectId = parseObjectId(req.params.id as string);
    if (!objectId) {
      res.status(404).json({ success: false, message: "Service not found" });
      return;
    }

    const service = await getServicesCollection().findOne({
      _id: objectId,
      approvalStatus: "approved",
      isAvailable: true,
    });
    if (!service) {
      res.status(404).json({ success: false, message: "Service not found" });
      return;
    }

    const technicianUser = await getUserCollection().findOne(
      { email: service.technicianEmail },
      { projection: { name: 1, image: 1, area: 1, bio: 1 } },
    );
    const serviceWithPlan = await attachTechnicianPlan(service);

    res.status(200).json({
      success: true,
      data: {
        ...serviceWithPlan,
        technician: {
          name: technicianUser?.name ?? service.technicianName,
          image: technicianUser?.image ?? "",
          area: technicianUser?.area ?? service.serviceArea,
          bio: technicianUser?.bio ?? "",
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

// ----- Technician-protected handlers ---------------------------------------

const EDITABLE_FIELDS = [
  "title",
  "category",
  "description",
  "image",
  "basePrice",
  "estimatedDuration",
  "serviceMode",
  "serviceArea",
] as const;

type ServiceInput = Partial<Pick<Service, (typeof EDITABLE_FIELDS)[number]>>;

function validateServiceInput(input: ServiceInput, { partial }: { partial: boolean }): string | null {
  const required: (keyof ServiceInput)[] = partial
    ? []
    : ["title", "category", "description", "basePrice", "estimatedDuration", "serviceMode", "serviceArea"];
  for (const field of required) {
    if (input[field] === undefined || input[field] === "") return `${field} is required`;
  }
  if (input.category !== undefined && !SERVICE_CATEGORIES.includes(input.category as ServiceCategory)) {
    return `category must be one of: ${SERVICE_CATEGORIES.join(", ")}`;
  }
  if (input.serviceMode !== undefined && !SERVICE_MODES.includes(input.serviceMode as ServiceMode)) {
    return `serviceMode must be one of: ${SERVICE_MODES.join(", ")}`;
  }
  if (input.basePrice !== undefined && (typeof input.basePrice !== "number" || input.basePrice <= 0)) {
    return "basePrice must be a number greater than 0";
  }
  return null;
}

function pickEditable(body: Record<string, unknown>): ServiceInput {
  const input: ServiceInput = {};
  for (const field of EDITABLE_FIELDS) {
    if (body[field] !== undefined) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (input as any)[field] = body[field];
    }
  }
  return input;
}

/** Load a service and enforce technician ownership. Returns null after responding. */
async function getOwnedService(
  req: Request,
  res: Response,
): Promise<Service | null> {
  const objectId = parseObjectId(req.params.id as string);
  if (!objectId) {
    res.status(404).json({ success: false, message: "Service not found" });
    return null;
  }
  const service = await getServicesCollection().findOne({ _id: objectId });
  if (!service) {
    res.status(404).json({ success: false, message: "Service not found" });
    return null;
  }
  if (service.technicianEmail !== req.user?.email) {
    res.status(403).json({ success: false, message: "You can only manage your own services" });
    return null;
  }
  return service;
}

/** POST /api/services — technician only; forced pending approval. */
export async function createService(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = pickEditable(req.body as Record<string, unknown>);
    const error = validateServiceInput(input, { partial: false });
    if (error) {
      res.status(400).json({ success: false, message: error });
      return;
    }

    // Free plan limit: at most 3 services.
    const requester = await getUserCollection().findOne({ email: req.user?.email });
    if ((requester?.plan ?? "free") === "free") {
      const existingCount = await getServicesCollection().countDocuments({
        technicianEmail: req.user?.email,
      });
      if (existingCount >= 3) {
        res.status(400).json({
          success: false,
          message: "Free plan allows up to 3 services. Upgrade to Pro for unlimited services.",
        });
        return;
      }
    }

    const service: Service = {
      title: input.title as string,
      category: input.category as ServiceCategory,
      description: input.description as string,
      image: input.image ?? "",
      basePrice: input.basePrice as number,
      estimatedDuration: input.estimatedDuration as string,
      serviceMode: input.serviceMode as ServiceMode,
      serviceArea: input.serviceArea as string,
      technicianId: req.user?.userId,
      technicianName: req.user?.name ?? "",
      technicianEmail: req.user?.email ?? "",
      approvalStatus: "pending",
      isAvailable: true,
      createdAt: new Date(),
    };

    const result = await getServicesCollection().insertOne(service);
    const created = await getServicesCollection().findOne({ _id: result.insertedId });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
}

/** GET /api/services/my — technician's own services (any approval status). */
export async function getMyServices(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const services = await getServicesCollection()
      .find({ technicianEmail: req.user?.email })
      .sort({ createdAt: -1 })
      .toArray();
    res.status(200).json({ success: true, data: await attachTechnicianPlans(services) });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/services/:id — owner only; resets approvalStatus to pending. */
export async function updateService(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const existing = await getOwnedService(req, res);
    if (!existing) return;

    const input = pickEditable(req.body as Record<string, unknown>);
    const error = validateServiceInput(input, { partial: true });
    if (error) {
      res.status(400).json({ success: false, message: error });
      return;
    }

    const updated = await getServicesCollection().findOneAndUpdate(
      { _id: existing._id },
      { $set: { ...input, approvalStatus: "pending" as const } },
      { returnDocument: "after" },
    );
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/services/:id/availability — owner only; sets or toggles isAvailable. */
export async function toggleServiceAvailability(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const existing = await getOwnedService(req, res);
    if (!existing) return;

    const requested = (req.body as { isAvailable?: unknown })?.isAvailable;
    const nextValue = typeof requested === "boolean" ? requested : !existing.isAvailable;

    const updated = await getServicesCollection().findOneAndUpdate(
      { _id: existing._id },
      { $set: { isAvailable: nextValue } },
      { returnDocument: "after" },
    );
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

/** DELETE /api/services/:id — owner only. */
export async function deleteService(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const existing = await getOwnedService(req, res);
    if (!existing) return;

    await getServicesCollection().deleteOne({ _id: existing._id });
    res.status(200).json({ success: true, message: "Service deleted successfully" });
  } catch (err) {
    next(err);
  }
}
