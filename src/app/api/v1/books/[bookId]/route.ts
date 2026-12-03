import { handleGetBook } from "@/server/books/handlers";
import { getDb } from "@/server/db";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/v1/books/[bookId]">,
) {
  const { bookId } = await ctx.params;
  return handleGetBook(request, getDb(), bookId);
}
