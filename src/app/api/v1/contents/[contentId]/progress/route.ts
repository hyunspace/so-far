import { getDb } from "@/server/db";
import { handleGetProgress, handleSaveProgress } from "@/server/progress/handlers";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/v1/contents/[contentId]/progress">,
) {
  const { contentId } = await ctx.params;
  return handleGetProgress(request, getDb(), contentId);
}

export async function PUT(
  request: Request,
  ctx: RouteContext<"/api/v1/contents/[contentId]/progress">,
) {
  const { contentId } = await ctx.params;
  return handleSaveProgress(request, getDb(), contentId);
}
