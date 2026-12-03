import { getDb } from "@/server/db";
import { handleGetMe, handlePatchMe } from "@/server/me/handlers";

export async function GET(request: Request) {
  return handleGetMe(request, getDb());
}

export async function PATCH(request: Request) {
  return handlePatchMe(request, getDb());
}
