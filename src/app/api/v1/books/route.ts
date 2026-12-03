import { handleRegisterBook, handleSearchWorks } from "@/server/books/handlers";
import { getDb } from "@/server/db";

export async function POST(request: Request) {
  return handleRegisterBook(request, getDb());
}

export async function GET(request: Request) {
  return handleSearchWorks(request, getDb());
}
