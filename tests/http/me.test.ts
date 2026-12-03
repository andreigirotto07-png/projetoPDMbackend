import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  findUnique: vi.fn(),
}));

vi.mock("../../src/lib/auth.js", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));

vi.mock("../../src/lib/db.js", () => ({
  prisma: { user: { findUnique: mocks.findUnique } },
}));

import { meRoutes } from "../../src/routes/me.js";
import { createTestApp } from "./helpers.js";

describe("GET /me", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when there is no session", async () => {
    mocks.getSession.mockResolvedValue(null);

    const app = await createTestApp();
    await app.register(meRoutes);

    const response = await app.inject({ method: "GET", url: "/me" });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: "Unauthorized",
      code: "UNAUTHORIZED",
    });
  });

  it("returns 200 with null when train data does not exist", async () => {
    mocks.getSession.mockResolvedValue({ user: { id: "user-1" } });
    mocks.findUnique.mockResolvedValue(null);

    const app = await createTestApp();
    await app.register(meRoutes);

    const response = await app.inject({ method: "GET", url: "/me" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toBeNull();
  });

  it("returns 200 with null when train data is partial", async () => {
    mocks.getSession.mockResolvedValue({ user: { id: "user-1" } });
    mocks.findUnique.mockResolvedValue({
      id: "user-1",
      name: "Andre",
      weightInGrams: 82500,
      heightInCentimeters: null,
      age: 28,
      bodyFatPercentage: 18,
    });

    const app = await createTestApp();
    await app.register(meRoutes);

    const response = await app.inject({ method: "GET", url: "/me" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toBeNull();
  });

  it("returns 200 with train data even for non-UUID user ids", async () => {
    mocks.getSession.mockResolvedValue({ user: { id: "user-1" } });
    mocks.findUnique.mockResolvedValue({
      id: "user-1",
      name: "Andre",
      weightInGrams: 82500,
      heightInCentimeters: 175,
      age: 28,
      bodyFatPercentage: 18,
    });

    const app = await createTestApp();
    await app.register(meRoutes);

    const response = await app.inject({ method: "GET", url: "/me" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      userId: "user-1",
      userName: "Andre",
      weightInGrams: 82500,
      heightInCentimeters: 175,
      age: 28,
      bodyFatPercentage: 18,
    });
  });
});
