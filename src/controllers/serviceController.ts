import type { NextFunction, Request, Response } from "express";
import { ObjectId } from "mongodb";
import { getServicesCollection, getUserCollection } from "../config/db.js";
import type { ServiceMode } from "../types/models.js";

const SERVICE_MODES: ServiceMode[] = ["onsite", "pickup", "remote"];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseObjectId(id: string): ObjectId | null {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

/** GET /api/services — public, approved + available only, MongoDB search/filter/sort. */
export async function getServices(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const filter: Record<string, unknown> = {
      approvalStatus: "approved",
      isAvailable: true,
    };

    const { search, category, serviceMode, sort, limit } = req.query;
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

    const parsedLimit = Number(limit);
    if (Number.isInteger(parsedLimit) && parsedLimit > 0) {
      cursor = cursor.limit(Math.min(parsedLimit, 100));
    }

    const services = await cursor.toArray();
    res.status(200).json({ success: true, data: services });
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

    res.status(200).json({
      success: true,
      data: {
        ...service,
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
