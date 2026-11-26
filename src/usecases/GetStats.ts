import dayjs from "dayjs";
import utc from "dayjs/plugin/utc.js";

import { prisma } from "../lib/db.js";

dayjs.extend(utc);

interface InputDto {
  userId: string;
  from: string;
  to: string;
}

interface OutputDto {
  workoutStreak: number;
  consistencyByDay: Record<
    string,
    {
      workoutDayCompleted: boolean;
      workoutDayStarted: boolean;
    }
  >;
  completedWorkoutsCount: number;
  conclusionRate: number;
  totalTimeInSeconds: number;
}

interface WorkoutSessionStats {
  startedAt: Date;
  completedAt: Date | null;
}

export class GetStats {
  async execute(dto: InputDto): Promise<OutputDto> {
    const fromDate = dayjs.utc(dto.from).startOf("day");
    const toDate = dayjs.utc(dto.to).endOf("day");

    const sessions = await prisma.workoutSession.findMany({
      where: {
        startedAt: {
          gte: fromDate.toDate(),
          lte: toDate.toDate(),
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
      Record<string, WorkoutSessionStats[]>
    >((acc, session) => {
      const date = dayjs.utc(session.startedAt).format("YYYY-MM-DD");
      return {
        ...acc,
        [date]: [...(acc[date] ?? []), session],
      };
    }, {});

    const consistencyByDay = Object.fromEntries(
      Object.entries(sessionsByDate).map(([date, daySessions]) => [
        date,
        {
          workoutDayStarted: daySessions.length > 0,
          workoutDayCompleted: daySessions.some(
            (session) => session.completedAt !== null,
          ),
        },
      ]),
    );

    const completedWorkoutsCount = sessions.filter(
      (session) => session.completedAt !== null,
    ).length;
    const conclusionRate =
      sessions.length === 0 ? 0 : completedWorkoutsCount / sessions.length;
    const totalTimeInSeconds = sessions.reduce((total, session) => {
      if (!session.completedAt) {
        return total;
      }
      return (
        total +
        dayjs
          .utc(session.completedAt)
          .diff(dayjs.utc(session.startedAt), "second")
      );
    }, 0);

    const rangeLength = Math.max(
      0,
      dayjs
        .utc(dto.to)
        .startOf("day")
        .diff(dayjs.utc(dto.from).startOf("day"), "day") + 1,
    );
    const rangeDates = Array.from({ length: rangeLength }, (_, index) =>
      dayjs.utc(dto.from).startOf("day").add(index, "day").format("YYYY-MM-DD"),
    );

    let currentStreak = 0;
    let workoutStreak = 0;
    rangeDates.forEach((date) => {
      if (consistencyByDay[date]?.workoutDayCompleted) {
        currentStreak += 1;
        workoutStreak = Math.max(workoutStreak, currentStreak);
        return;
      }
      currentStreak = 0;
    });

    return {
      workoutStreak,
      consistencyByDay,
      completedWorkoutsCount,
      conclusionRate,
      totalTimeInSeconds,
    };
  }
}
