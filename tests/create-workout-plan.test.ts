import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const tx = {
    workoutPlan: {
      update: vi.fn(),
      create: vi.fn(),
      findUnique: vi.fn(),
    },
  };

  return {
    tx,
    findFirst: vi.fn(),
    transaction: vi.fn(
      (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx),
    ),
  };
});

vi.mock("../src/lib/db.js", () => ({
  prisma: {
    workoutPlan: {
      findFirst: mocks.findFirst,
    },
    $transaction: mocks.transaction,
  },
}));

import { CreateWorkoutPlan } from "../src/usecases/CreateWorkoutPlan.js";

const input = {
  userId: "user-1",
  name: "Plano A",
  workoutDays: [
    {
      name: "Superior",
      weekDay: "MONDAY" as const,
      isRest: false,
      estimatedDurationInSeconds: 3600,
      coverImageUrl: "https://example.com/superior.jpg",
      exercises: [
        {
          order: 0,
          name: "Supino",
          sets: 3,
          reps: 10,
          restTimeInSeconds: 90,
        },
      ],
    },
    {
      name: "Descanso",
      weekDay: "SUNDAY" as const,
      isRest: true,
      estimatedDurationInSeconds: 0,
      coverImageUrl: "https://example.com/descanso.jpg",
      exercises: [],
    },
  ],
};

describe("CreateWorkoutPlan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("deactivates the active plan and maps the created plan", async () => {
    mocks.findFirst.mockResolvedValue({ id: "old-plan" });
    mocks.tx.workoutPlan.update.mockResolvedValue({});
    mocks.tx.workoutPlan.create.mockResolvedValue({ id: "plan-1" });
    mocks.tx.workoutPlan.findUnique.mockResolvedValue({
      id: "plan-1",
      name: "Plano A",
      workoutDays: [
        {
          name: "Superior",
          weekDay: "MONDAY",
          isRest: false,
          estimatedDurationInSeconds: 3600,
          coverImageUrl: "https://example.com/superior.jpg",
          exercises: [
            {
              order: 0,
              name: "Supino",
              sets: 3,
              reps: 10,
              restTimeInSeconds: 90,
            },
          ],
        },
        {
          name: "Descanso",
          weekDay: "SUNDAY",
          isRest: true,
          estimatedDurationInSeconds: 0,
          coverImageUrl: "https://example.com/descanso.jpg",
          exercises: [],
        },
      ],
    });

    const result = await new CreateWorkoutPlan().execute(input);

    expect(result).toEqual({
      id: "plan-1",
      name: "Plano A",
      workoutDays: input.workoutDays,
    });
    expect(mocks.findFirst).toHaveBeenCalledWith({
      where: { isActive: true, userId: "user-1" },
    });
    expect(mocks.tx.workoutPlan.update).toHaveBeenCalledWith({
      where: { id: "old-plan" },
      data: { isActive: false },
    });
    expect(mocks.tx.workoutPlan.create).toHaveBeenCalledTimes(1);
  });

  it("does not deactivate any plan when there is no active plan", async () => {
    mocks.findFirst.mockResolvedValue(null);
    mocks.tx.workoutPlan.create.mockResolvedValue({ id: "plan-1" });
    mocks.tx.workoutPlan.findUnique.mockResolvedValue({
      id: "plan-1",
      name: "Plano A",
      workoutDays: [],
    });

    await new CreateWorkoutPlan().execute(input);

    expect(mocks.tx.workoutPlan.update).not.toHaveBeenCalled();
  });
});
