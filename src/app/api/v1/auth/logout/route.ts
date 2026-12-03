import { handleLogout } from "@/server/auth/handlers";
import { getDb } from "@/server/db";

export async function POST(request: Request) {
  return handleLogout(request, getDb());
}
