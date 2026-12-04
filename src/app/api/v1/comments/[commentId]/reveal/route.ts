import { getDb } from "@/server/db";
import { handleRevealComment } from "@/server/comments/handlers";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/v1/comments/[commentId]/reveal">,
) {
  const { commentId } = await ctx.params;
  return handleRevealComment(request, getDb(), commentId);
}
