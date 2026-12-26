import { describe, expect, it } from "vitest";
import { categorySchema, destinationSchema, inviteSchema, slugSchema } from "./schemas";

describe("slugSchema", () => {
  it.each(["el-nido", "cebu", "metro-manila-2"])("accepts %s", (s) => expect(slugSchema.safeParse(s).success).toBe(true));
  it.each(["El-Nido", "el nido", "-el", "el-", "el--nido", "café", ""])("rejects %j", (s) =>
    expect(slugSchema.safeParse(s).success).toBe(false),
  );
});

const dest = {
  slug: "siargao", name: "Siargao", kind: "island", province: "Surigao del Norte", islandGroup: "Mindanao",
  lat: "9.8482", lng: "126.0458", tagline: "", sortOrder: "3",
};

describe("destinationSchema", () => {
  it("parses form strings and a checkbox", () => {
    const r = destinationSchema.parse({ ...dest, isActive: "on" });
    expect(r).toMatchObject({ lat: 9.8482, lng: 126.0458, sortOrder: 3, isActive: true });
    expect(destinationSchema.parse(dest).isActive).toBe(false);
  });
  it.each(["admin", "api", "near", "plans", "manifest"])("rejects the reserved slug %s", (slug) => {
    expect(destinationSchema.safeParse({ ...dest, slug }).success).toBe(false);
  });
  it("rejects out-of-range coordinates, bad enums and fractional order", () => {
    for (const bad of [{ lat: "91" }, { lng: "-181" }, { lat: "abc" }, { kind: "country" }, { islandGroup: "Palawan" }, { sortOrder: "1.5" }]) {
      expect(destinationSchema.safeParse({ ...dest, ...bad }).success).toBe(false);
    }
  });
});

describe("categorySchema", () => {
  const cat = { slug: "clothing", name: "Clothing", plural: "Clothing shops", icon: "shirt", sortOrder: "1" };
  it("accepts real lucide icons and an empty icon", () => {
    expect(categorySchema.safeParse(cat).success).toBe(true);
    expect(categorySchema.safeParse({ ...cat, icon: "bed-double" }).success).toBe(true);
    expect(categorySchema.safeParse({ ...cat, icon: "" }).success).toBe(true);
  });
  it("rejects unknown icons", () => {
    expect(categorySchema.safeParse({ ...cat, icon: "not-an-icon" }).success).toBe(false);
    expect(categorySchema.safeParse({ ...cat, icon: "Coffee" }).success).toBe(false);
  });
});

describe("inviteSchema", () => {
  it("lowercases the email and requires a valid role", () => {
    expect(inviteSchema.parse({ name: "A", email: " A@B.com ", role: "admin" }).email).toBe("a@b.com");
    expect(inviteSchema.safeParse({ name: "A", email: "nope", role: "admin" }).success).toBe(false);
    expect(inviteSchema.safeParse({ name: "A", email: "a@b.com", role: "owner" }).success).toBe(false);
  });
});
