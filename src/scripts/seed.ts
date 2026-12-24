/**
 * Idempotent FixMate seed — safe to run repeatedly (upserts only, no duplicates).
 *
 * Run:  npm run seed        (requires MONGODB_URI / DB_NAME in server/.env)
 *
 * Test accounts (stored in the BetterAuth `user` collection by email):
 *   admin@fixmate.test       role: admin       intended password: FixMate@123
 *   arif.hossain@fixmate.test role: technician intended password: FixMate@123
 *   tanvir.ahmed@fixmate.test role: technician intended password: FixMate@123
 *   nusrat.jahan@fixmate.test role: customer   intended password: FixMate@123
 *
 * Note: this script seeds profiles only — it never stores passwords. To log in
 * for testing, sign up via BetterAuth with the same email + intended password;
 * the seeded profile (role, phone, area, …) is matched by email.
 */
import { ObjectId } from "mongodb";
import { connectDB, disconnectDB, getBookingsCollection, getPaymentsCollection, getServicesCollection, getUserCollection } from "../config/db.js";
import type { Booking, Payment, Service, User } from "../types/models.js";

const now = new Date();
const day = 24 * 60 * 60 * 1000;
const daysFromNow = (n: number) => new Date(now.getTime() + n * day);
const img = (label: string) => `https://placehold.co/800x600?text=${encodeURIComponent(label)}`;

// ---------------------------------------------------------------- users
type SeedUser = Pick<User, "name" | "email" | "role" | "phone" | "area" | "bio" | "image"> & {
  intendedPassword: string;
};

export const SEED_USERS: SeedUser[] = [
  {
    name: "Farhana Rahman",
    email: "admin@fixmate.test",
    role: "admin",
    phone: "+8801700000001",
    area: "Gulshan, Dhaka",
    bio: "FixMate platform administrator. Approves technicians and services, monitors bookings and payments.",
    image: "https://i.pravatar.cc/150?img=47",
    intendedPassword: "FixMate@123",
  },
  {
    name: "Arif Hossain",
    email: "arif.hossain@fixmate.test",
    role: "technician",
    phone: "+8801700000002",
    area: "Mirpur, Dhaka",
    bio: "Senior repair technician — smartphones, laptops, TVs and home electrical work. 8 years of experience.",
    image: "https://i.pravatar.cc/150?img=12",
    intendedPassword: "FixMate@123",
  },
  {
    name: "Tanvir Ahmed",
    email: "tanvir.ahmed@fixmate.test",
    role: "technician",
    phone: "+8801700000003",
    area: "Uttara, Dhaka",
    bio: "Home-appliance specialist — AC, refrigerator and washing-machine servicing and repair. 6 years of experience.",
    image: "https://i.pravatar.cc/150?img=33",
    intendedPassword: "FixMate@123",
  },
  {
    name: "Nusrat Jahan",
    email: "nusrat.jahan@fixmate.test",
    role: "customer",
    phone: "+8801700000004",
    area: "Dhanmondi, Dhaka",
    bio: "Regular FixMate customer for phone, AC and appliance repairs.",
    image: "https://i.pravatar.cc/150?img=44",
    intendedPassword: "FixMate@123",
  },
  {
    name: "Rahim Uddin",
    email: "rahim.uddin@fixmate.test",
    role: "customer",
    phone: "+8801700000005",
    area: "Banani, Dhaka",
    bio: "FixMate customer for home appliance servicing.",
    image: "https://i.pravatar.cc/150?img=59",
    intendedPassword: "FixMate@123",
  },
];

// ------------------------------------------------------------- services
const ARIF = SEED_USERS[1];
const TANVIR = SEED_USERS[2];

type SeedService = Omit<Service, "_id" | "createdAt" | "technicianName" | "technicianEmail"> & {
  technician: SeedUser;
};

const s = (
  title: string,
  category: SeedService["category"],
  description: string,
  basePrice: number,
  estimatedDuration: string,
  serviceMode: SeedService["serviceMode"],
  serviceArea: string,
  technician: SeedUser,
): SeedService => ({
  title, category, description, image: img(title), basePrice, estimatedDuration,
  serviceMode, serviceArea, technician, approvalStatus: "approved", isAvailable: true,
});

export const SEED_SERVICES: SeedService[] = [
  s("Smartphone Screen Replacement", "Smartphone", "Cracked screen or touch not responding? Original-quality display replacement for all major phone models with a 90-day service warranty.", 65, "60-90 minutes", "pickup", "Mirpur, Dhaka", ARIF),
  s("Smartphone Battery Replacement", "Smartphone", "Phone swelling, draining fast or shutting down? Safe battery swap with a health check and charging-port cleaning included.", 35, "30-45 minutes", "pickup", "Mirpur, Dhaka", ARIF),
  s("Laptop Screen & Keyboard Replacement", "Laptop & PC", "Broken laptop display, dead keys or backlight bleeding — genuine-grade panels and keyboards fitted with data-safety checks.", 85, "1-2 hours", "pickup", "Mirpur, Dhaka", ARIF),
  s("PC Tune-up & OS Reinstall", "Laptop & PC", "Slow computer? Full cleanup, malware removal, driver updates and a fresh OS install with your files backed up first.", 45, "2-3 hours", "remote", "Dhaka (all areas)", ARIF),
  s("AC General Servicing", "AC", "Deep-clean servicing for split and window ACs — filters, coils and drain flushed, gas pressure checked, airflow restored.", 40, "60-90 minutes", "onsite", "Uttara, Dhaka", TANVIR),
  s("AC Gas Refill & Cooling Repair", "AC", "AC running but not cooling? Leak test, vacuum and refrigerant refill (R22/R32/R410A) with a cooling-performance report.", 70, "1-2 hours", "onsite", "Uttara, Dhaka", TANVIR),
  s("Refrigerator Cooling Repair", "Refrigerator", "Fridge not cooling, frosting up or making noise? Compressor, thermostat and gas diagnosis with on-the-spot repair where possible.", 55, "1-2 hours", "onsite", "Uttara, Dhaka", TANVIR),
  s("Refrigerator Compressor Service", "Refrigerator", "Compressor replacement and re-gassing for single/double-door refrigerators, including temperature calibration.", 120, "2-3 hours", "onsite", "Dhaka (all areas)", TANVIR),
  s("Smart TV Panel Repair", "TV", "Lines on screen, no display or no sound? Panel-level diagnosis and board repair for LED/Smart TVs up to 55 inch.", 95, "1-2 hours", "pickup", "Mirpur, Dhaka", ARIF),
  s("TV Wall Mounting & Setup", "TV", "Safe wall mounting with cable hiding, plus first-time Smart TV setup — Wi-Fi, apps and channel tuning included.", 30, "45-60 minutes", "onsite", "Mirpur, Dhaka", ARIF),
  s("Washing Machine Drum Repair", "Washing Machine", "Washer vibrating, leaking or not spinning? Drum, belt and motor repair for top-load and front-load machines.", 50, "1-2 hours", "onsite", "Uttara, Dhaka", TANVIR),
  s("Fully Automatic Washer Servicing", "Washing Machine", "Complete service — drum descaling, filter and drain cleaning, spin-cycle calibration and a test wash.", 38, "60-90 minutes", "onsite", "Uttara, Dhaka", TANVIR),
  s("Home Wiring & Switchboard Repair", "Electrical", "Sparking sockets, tripping breaker or dead outlets? Licensed electrician traces faults and rewires switchboards safely.", 45, "1-2 hours", "onsite", "Mirpur, Dhaka", ARIF),
  s("Ceiling Fan & Light Installation", "Electrical", "Ceiling fan, chandelier and light fitting with ceiling-hook safety check and switch testing. Multiple fixtures welcome.", 25, "30-60 minutes", "onsite", "Mirpur, Dhaka", ARIF),
  s("Inverter / UPS Installation", "Electrical", "Home inverter/UPS setup with battery health check, proper load wiring and changeover-switch safety testing.", 60, "1-2 hours", "onsite", "Dhaka (all areas)", TANVIR),
];

// --------------------------------------------------------------- seed run
async function seedUsers() {
  const col = getUserCollection();
  const ids = new Map<string, ObjectId>();
  for (const u of SEED_USERS) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- intendedPassword is documentation only, never stored
    const { intendedPassword: _pw, ...profile } = u;
    const doc: User = { ...profile, emailVerified: true, updatedAt: now };
    const res = await col.updateOne(
      { email: u.email },
      { $set: doc, $setOnInsert: { createdAt: now } },
      { upsert: true },
    );
    const id = res.upsertedId ?? (await col.findOne({ email: u.email }))?._id;
    if (id) ids.set(u.email, id as ObjectId);
  }
  console.log(`👤 Users upserted: ${SEED_USERS.length} (1 admin, 2 technicians, 2 customers)`);
  return ids;
}

async function seedServices(userIds: Map<string, ObjectId>) {
  const col = getServicesCollection();
  const ids = new Map<string, ObjectId>();
  for (const svc of SEED_SERVICES) {
    const { technician, ...rest } = svc;
    const doc: Service = {
      ...rest,
      technicianId: userIds.get(technician.email),
      technicianName: technician.name,
      technicianEmail: technician.email,
      createdAt: now,
    };
    const filter = { title: svc.title, technicianEmail: technician.email };
    const res = await col.updateOne(filter, { $set: doc }, { upsert: true });
    const id = res.upsertedId ?? (await col.findOne(filter))?._id;
    if (id) ids.set(svc.title, id as ObjectId);
  }
  console.log(`🛠️  Services upserted: ${SEED_SERVICES.length} approved across ${new Set(SEED_SERVICES.map((x) => x.category)).size} categories`);
  return ids;
}

const svcByTitle = (title: string, serviceIds: Map<string, ObjectId>) => {
  const id = serviceIds.get(title);
  if (!id) throw new Error(`Seed service not found: ${title}`);
  return id;
};

async function seedBookings(userIds: Map<string, ObjectId>, serviceIds: Map<string, ObjectId>) {
  const col = getBookingsCollection();
  const customer = (email: string) => SEED_USERS.find((u) => u.email === email)!;
  const techOf = (title: string) => SEED_SERVICES.find((x) => x.title === title)!.technician;

  type SeedBooking = {
    serviceTitle: string; customerEmail: string; status: Booking["status"];
    paymentStatus: Booking["paymentStatus"]; preferredDate: Date;
    address: string; problemDescription: string; finalAmount: number;
  };
  const seeds: SeedBooking[] = [
    { serviceTitle: "Smartphone Screen Replacement", customerEmail: "nusrat.jahan@fixmate.test", status: "requested", paymentStatus: "unpaid", preferredDate: daysFromNow(2), address: "House 12, Road 5, Dhanmondi, Dhaka", problemDescription: "Cracked the screen yesterday — touch still works but the glass is splintered at the corner.", finalAmount: 65 },
    { serviceTitle: "AC General Servicing", customerEmail: "rahim.uddin@fixmate.test", status: "accepted", paymentStatus: "unpaid", preferredDate: daysFromNow(1), address: "House 3, Road 11, Banani, Dhaka", problemDescription: "AC cooling is weak and there is a musty smell when it starts.", finalAmount: 40 },
    { serviceTitle: "PC Tune-up & OS Reinstall", customerEmail: "nusrat.jahan@fixmate.test", status: "in-progress", paymentStatus: "unpaid", preferredDate: daysFromNow(0), address: "Remote session (Dhanmondi, Dhaka)", problemDescription: "Laptop takes 10 minutes to boot and Chrome freezes constantly. Need a clean reinstall.", finalAmount: 45 },
    { serviceTitle: "Refrigerator Cooling Repair", customerEmail: "rahim.uddin@fixmate.test", status: "completed", paymentStatus: "paid", preferredDate: daysFromNow(-3), address: "House 3, Road 11, Banani, Dhaka", problemDescription: "Fridge stopped cooling on the lower shelf; food spoiled overnight.", finalAmount: 55 },
    { serviceTitle: "TV Wall Mounting & Setup", customerEmail: "nusrat.jahan@fixmate.test", status: "completed", paymentStatus: "paid", preferredDate: daysFromNow(-6), address: "House 12, Road 5, Dhanmondi, Dhaka", problemDescription: "New 43-inch Smart TV arrived — needs wall mounting in the living room and setup.", finalAmount: 30 },
  ];

  const bookingIds = new Map<string, ObjectId>();
  for (const b of seeds) {
    const service = SEED_SERVICES.find((x) => x.title === b.serviceTitle)!;
    const cust = customer(b.customerEmail);
    const tech = techOf(b.serviceTitle);
    const doc: Booking = {
      serviceId: svcByTitle(b.serviceTitle, serviceIds),
      serviceTitle: service.title,
      serviceCategory: service.category,
      serviceImage: service.image,
      basePrice: service.basePrice,
      estimatedDuration: service.estimatedDuration,
      serviceMode: service.serviceMode,
      technicianId: userIds.get(tech.email),
      technicianName: tech.name,
      technicianEmail: tech.email,
      customerId: userIds.get(cust.email),
      customerName: cust.name,
      customerEmail: cust.email,
      customerPhone: cust.phone,
      address: b.address,
      preferredDate: b.preferredDate,
      problemDescription: b.problemDescription,
      status: b.status,
      seedKey: `seed:${b.serviceTitle}|${b.customerEmail}`,
      finalAmount: b.finalAmount,
      paymentStatus: b.paymentStatus,
    };
    const filter = { seedKey: doc.seedKey };
    const res = await col.updateOne(filter, { $setOnInsert: { ...doc, createdAt: now, updatedAt: now } }, { upsert: true });
    const id = res.upsertedId ?? (await col.findOne(filter))?._id;
    if (id) bookingIds.set(`${b.serviceTitle}|${b.customerEmail}`, id as ObjectId);
  }
  console.log(`📅 Bookings upserted: ${seeds.length} (requested, accepted, in-progress, completed ×2)`);
  return bookingIds;
}

async function seedPayments(userIds: Map<string, ObjectId>, bookingIds: Map<string, ObjectId>) {
  const col = getPaymentsCollection();
  const bookingId = bookingIds.get("Refrigerator Cooling Repair|rahim.uddin@fixmate.test");
  if (!bookingId) throw new Error("Completed seed booking not found for payment");
  const cust = SEED_USERS.find((u) => u.email === "rahim.uddin@fixmate.test")!;
  const tech = SEED_USERS.find((u) => u.email === "tanvir.ahmed@fixmate.test")!;
  const payment: Payment = {
    bookingId,
    serviceTitle: "Refrigerator Cooling Repair",
    customerId: userIds.get(cust.email),
    customerName: cust.name,
    customerEmail: cust.email,
    technicianId: userIds.get(tech.email),
    technicianName: tech.name,
    technicianEmail: tech.email,
    amount: 55,
    currency: "usd",
    transactionId: "pi_test_fixmate_seed_001",
    stripeSessionId: "cs_test_fixmate_seed_001",
    paymentStatus: "paid",
    paidAt: daysFromNow(-3),
  };
  await col.updateOne(
    { stripeSessionId: payment.stripeSessionId },
    { $setOnInsert: payment },
    { upsert: true },
  );
  console.log("💳 Payments upserted: 1 (completed refrigerator repair, stripeSessionId cs_test_fixmate_seed_001)");
}

export async function seed(): Promise<void> {
  await connectDB();
  const userIds = await seedUsers();
  const serviceIds = await seedServices(userIds);
  const bookingIds = await seedBookings(userIds, serviceIds);
  await seedPayments(userIds, bookingIds);

  console.log("\nSeed test accounts (intended passwords — sign up via BetterAuth with same email):");
  for (const u of SEED_USERS) console.log(`  ${u.role.padEnd(10)} ${u.email}  /  ${u.intendedPassword}`);
  console.log("\n✅ Seed complete (idempotent — safe to re-run).");
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  seed()
    .catch((err) => { console.error("❌ Seed failed:", err); process.exitCode = 1; })
    .finally(() => disconnectDB());
}
