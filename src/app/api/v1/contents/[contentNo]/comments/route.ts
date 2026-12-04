import { getDb } from "@/server/db";
import { handleListComments } from "@/server/comments/handlers";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/v1/contents/[contentNo]/comments">,
) {
  const { contentNo } = await ctx.params;
  return handleListComments(request, getDb(), contentNo);
}
