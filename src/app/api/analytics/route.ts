import { connection, NextResponse } from "next/server";
import {
  getHookPerformanceAnalytics,
  getPipelineStats,
  listOutreachLearnings,
} from "@/lib/db";

export async function GET() {
  await connection();
  return NextResponse.json({
    stats: getPipelineStats(),
    hookPerformance: getHookPerformanceAnalytics(),
    learnings: listOutreachLearnings(50),
  });
}
