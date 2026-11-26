import dayjs from "dayjs";
import utc from "dayjs/plugin/utc.js";

import { NotFoundError } from "../errors/index.js";
import { WeekDay } from "../generated/prisma/enums.js";
import { prisma } from "../lib/db.js";

dayjs.extend(utc);

interface InputDto {
  userId: string;
  date: string;
}

interface OutputDto {
  activeWorkoutPlanId: string;
  todayWorkoutDay: {
    workoutPlanId: string;
    id: string;
    name: string;
    isRest: boolean;
    weekDay: WeekDay;
    estimatedDurationInSeconds: number;
    coverImageUrl?: string;
    exercisesCount: number;
  };
  workoutStreak: number;
  consistencyByDay: Record<
    string,
    {
      workoutDayCompleted: boolean;
      workoutDayStarted: boolean;
    }
  >;
}

const weekDaysByDayjsDay: WeekDay[] = [
  WeekDay.SUNDAY,
  WeekDay.MONDAY,
  WeekDay.TUESDAY,
  WeekDay.WEDNESDAY,
  WeekDay.THURSDAY,
  WeekDay.FRIDAY,
  WeekDay.SATURDAY,
];

export class GetHome {
  async execute(dto: InputDto): Promise<OutputDto> {
    const requestedDate = dayjs.utc(dto.date);
    const weekStart = requestedDate
      .subtract(requestedDate.day(), "day")
      .startOf("day");
    const weekEnd = weekStart.add(6, "day").endOf("day");
    const weekDates = Array.from({ length: 7 }, (_, index) =>
      weekStart.add(index, "day").format("YYYY-MM-DD"),
    );

    const workoutPlan = await prisma.workoutPlan.findFirst({
      where: {
        userId: dto.userId,
        isActive: true,
      },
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

    if (!workoutPlan) {
      throw new NotFoundError("Active workout plan not found");
    }

    const weekDay = weekDaysByDayjsDay[requestedDate.day()];
    const todayWorkoutDay = workoutPlan.workoutDays.find(
      (workoutDay) => workoutDay.weekDay === weekDay,
    );

    if (!todayWorkoutDay) {
      throw new NotFoundError("Workout day not found");
    }

    const sessions = await prisma.workoutSession.findMany({
      where: {
        startedAt: {
          gte: weekStart.toDate(),
          lte: weekEnd.toDate(),
        },
        workoutDay: {
          workoutPlan: {
            userId: dto.userId,
          },
        },
      },
      select: {
        startedAt: true,
        completedAt: true,
      },
    });

    const sessionsByDate = sessions.reduce<
      Record<string, Array<{ completedAt: Date | null }>>
    >((acc, session) => {
      const date = dayjs.utc(session.startedAt).format("YYYY-MM-DD");
      return {
        ...acc,
        [date]: [...(acc[date] ?? []), { completedAt: session.completedAt }],
      };
    }, {});

    const consistencyByDay = Object.fromEntries(
      weekDates.map((date) => {
        const daySessions = sessionsByDate[date] ?? [];
        return [
          date,
          {
            workoutDayStarted: daySessions.length > 0,
            workoutDayCompleted: daySessions.some(
              (session) => session.completedAt !== null,
            ),
          },
        ];
      }),
    );

    let currentStreak = 0;
    let workoutStreak = 0;
    weekDates.forEach((date) => {
      if (consistencyByDay[date].workoutDayCompleted) {
        currentStreak += 1;
        workoutStreak = Math.max(workoutStreak, currentStreak);
        return;
      }
      currentStreak = 0;
    });

    return {
      activeWorkoutPlanId: workoutPlan.id,
      todayWorkoutDay: {
        workoutPlanId: todayWorkoutDay.workoutPlanId,
        id: todayWorkoutDay.id,
        name: todayWorkoutDay.name,
        isRest: todayWorkoutDay.isRest,
        weekDay: todayWorkoutDay.weekDay,
        estimatedDurationInSeconds: todayWorkoutDay.estimatedDurationInSeconds,
        coverImageUrl: todayWorkoutDay.coverImageUrl ?? undefined,
        exercisesCount: todayWorkoutDay._count.exercises,
      },
      workoutStreak,
      consistencyByDay,
    };
  }
}
