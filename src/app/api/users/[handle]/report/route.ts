import { ok, parseJson, protectedRoute } from "@/lib/api/handler";
import { reportSchema } from "@/lib/validation/user";
import { reportService } from "@/services/report.service";

/** POST /api/users/:id/report */
export const POST = protectedRoute<{ handle: string }>(async ({ req, params, userId }) => {
  const input = await parseJson(req, reportSchema);
  const report = await reportService.report(userId, params.handle, input);
  return ok({ report }, { status: 201 });
});
