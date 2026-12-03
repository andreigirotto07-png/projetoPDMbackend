import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  execute: vi.fn(),
}));

vi.mock("../../src/lib/auth.js", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));

vi.mock("../../src/usecases/CreateWorkoutPlan.js", () => ({
  CreateWorkoutPlan: class {
    execute = mocks.execute;
  },
}));

import { NotFoundError } from "../../src/errors/index.js";
import { workoutPlanRoutes } from "../../src/routes/workout-plan.js";
import { createTestApp } from "./helpers.js";

const validBody = {
  name: "Plano A",
  workoutDays: [
    {
      name: "Superior",
      weekDay: "MONDAY",
      isRest: false,
      estimatedDurationInSeconds: 3600,
      exercises: [
        {
          name: "Supino",
          order: 0,
          sets: 3,
          reps: 10,
          restTimeInSeconds: 90,
        },
      ],
    },
  ],
};

const createdPlan = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Plano A",
  workoutDays: validBody.workoutDays,
};

const injectCreate = async (body: unknown, authenticated: boolean) => {
  mocks.getSession.mockResolvedValue(
    authenticated ? { user: { id: "user-1" } } : null,
  );

  const app = await createTestApp();
  await app.register(workoutPlanRoutes, { prefix: "/workout-plans" });

  return app.inject({
    method: "POST",
    url: "/workout-plans",
    payload: body,
    headers: { "content-type": "application/json" },
  });
};

describe("POST /workout-plans", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when there is no session", async () => {
    const response = await injectCreate(validBody, false);

    expect(response.statusCode).toBe(401);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid weekDay", async () => {
    const response = await injectCreate(
      {
        ...validBody,
        workoutDays: [{ ...validBody.workoutDays[0], weekDay: "FUNDAY" }],
      },
      false,
    );

    expect(response.statusCode).toBe(400);
  });

  it("returns 201 with the created plan using the authenticated user id", async () => {
    mocks.execute.mockResolvedValue(createdPlan);

    const response = await injectCreate(validBody, true);

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual(createdPlan);
    expect(mocks.execute).toHaveBeenCalledWith({
      userId: "user-1",
      name: validBody.name,
      workoutDays: validBody.workoutDays,
    });
  });

  it("maps NotFoundError to 404", async () => {
    mocks.execute.mockRejectedValue(new NotFoundError("User not found"));

    const response = await injectCreate(validBody, true);

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "User not found",
      code: "NOT_FOUND_ERROR",
    });
  });
});
