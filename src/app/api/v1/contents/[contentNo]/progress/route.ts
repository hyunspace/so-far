import { getDb } from "@/server/db";
import { handleGetProgress, handleSaveProgress } from "@/server/progress/handlers";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/v1/contents/[contentNo]/progress">,
) {
  const { contentNo } = await ctx.params;
  return handleGetProgress(request, getDb(), contentNo);
}

export async function PUT(
  request: Request,
  ctx: RouteContext<"/api/v1/contents/[contentNo]/progress">,
) {
  const { contentNo } = await ctx.params;
  return handleSaveProgress(request, getDb(), contentNo);
}
