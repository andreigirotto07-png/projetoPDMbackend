import { beforeEach, describe, expect, it, vi } from "vitest";

const { workoutPlanFindMany } = vi.hoisted(() => ({
  workoutPlanFindMany: vi.fn(),
}));

vi.mock("../src/lib/db.js", () => ({
  prisma: {
    workoutPlan: {
      findMany: workoutPlanFindMany,
    },
  },
}));

import { ListWorkoutPlans } from "../src/usecases/ListWorkoutPlans.js";

describe("ListWorkoutPlans", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps plans, days and exercise counts without exposing Prisma models", async () => {
    workoutPlanFindMany.mockResolvedValue([
      {
        id: "plan-1",
        name: "Plano A",
        isActive: true,
        workoutDays: [
          {
            weekDay: "MONDAY",
            name: "Superior",
            isRest: false,
            estimatedDurationInSeconds: 3600,
            _count: { exercises: 6 },
          },
          {
            weekDay: "SUNDAY",
            name: "Descanso",
            isRest: true,
            estimatedDurationInSeconds: 0,
            _count: { exercises: 0 },
          },
        ],
      },
    ]);

    const result = await new ListWorkoutPlans().execute({ userId: "user-1" });

    expect(result).toEqual([
      {
        id: "plan-1",
        name: "Plano A",
        isActive: true,
        workoutDays: [
          {
            weekDay: "MONDAY",
            name: "Superior",
            isRest: false,
            estimatedDurationInSeconds: 3600,
            exercisesCount: 6,
          },
          {
            weekDay: "SUNDAY",
            name: "Descanso",
            isRest: true,
            estimatedDurationInSeconds: 0,
            exercisesCount: 0,
          },
        ],
      },
    ]);
    expect(workoutPlanFindMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
      orderBy: { createdAt: "desc" },
      include: {
        workoutDays: {
          include: {
            _count: {
              select: { exercises: true },
            },
          },
        },
      },
    });
  });

  it("returns an empty array when the user has no plans", async () => {
    workoutPlanFindMany.mockResolvedValue([]);

    const result = await new ListWorkoutPlans().execute({ userId: "user-1" });

    expect(result).toEqual([]);
  });
});
