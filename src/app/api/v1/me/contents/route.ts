import { getDb } from "@/server/db";
import { handleListMyContents } from "@/server/progress/handlers";

export async function GET(request: Request) {
  return handleListMyContents(request, getDb());
}
