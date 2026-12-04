import { getDb } from "@/server/db";
import { handleListComments } from "@/server/comments/handlers";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/v1/contents/[contentId]/comments">,
) {
  const { contentId } = await ctx.params;
  return handleListComments(request, getDb(), contentId);
}
