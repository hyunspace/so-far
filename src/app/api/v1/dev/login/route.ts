import { handleDevLogin } from "@/server/auth/handlers";
import { getDb } from "@/server/db";

export async function POST(request: Request) {
  return handleDevLogin(request, getDb());
}
