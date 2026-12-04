import { getDb } from "@/server/db";
import { handleListReplies } from "@/server/comments/handlers";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/v1/comments/[commentId]/replies">,
) {
  const { commentId } = await ctx.params;
  return handleListReplies(request, getDb(), commentId);
}
