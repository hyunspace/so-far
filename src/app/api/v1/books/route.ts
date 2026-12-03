import { handleRegisterBook } from "@/server/books/handlers";
import { getDb } from "@/server/db";

export async function POST(request: Request) {
  return handleRegisterBook(request, getDb());
}
