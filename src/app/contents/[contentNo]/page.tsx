import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { DevLogin } from "@/components/DevLogin";
import { ThreadBody } from "@/components/ThreadBody";
import { contentNoSchema } from "@/lib/schemas";
import { pickTitle } from "@/lib/work-title";
import { isDevMockAllowed } from "@/server/auth/env";
import { getCurrentUserFromCookies } from "@/server/auth/current-user";
import { getDb } from "@/server/db";
import { getBook } from "@/server/services/books";
import { findContentIdByNo, getProgress } from "@/server/services/progress";

export default async function ThreadPage({ params }: PageProps<"/contents/[contentNo]">) {
  const { contentNo } = await params;
  const no = contentNoSchema.safeParse(contentNo);
  if (!no.success) notFound();

  const db = getDb();
  const contentId = await findContentIdByNo(db, no.data);
  if (!contentId) notFound();
  const [book, user, locale, t, tn] = await Promise.all([
    getBook(db, contentId),
    getCurrentUserFromCookies(db),
    getLocale(),
    getTranslations("Thread"),
    getTranslations("Notice"),
  ]);
  if (!book) notFound();

  const savedRow = user ? await getProgress(db, user.id, book.id) : null;
  const title = pickTitle(book.title, locale);

  return (
    <main className="pb-24">
      <nav className="sticky top-0 z-20 flex h-[61px] items-center justify-between border-b border-line bg-bg/95 px-[23px] backdrop-blur">
        <Link href="/" aria-label={t("backHome")} className="grid size-11 place-items-center text-[20px]">
          ‹
        </Link>
        <span className="font-serif text-[27px] font-bold tracking-[-1.5px]">
          so far<span className="text-green-soft">.</span>
        </span>
        <span className="text-[11px] tracking-[0.04em] text-muted">{t("readTogether")}</span>
      </nav>

      <header className="px-6 pb-[18px] pt-[25px]">
        <div className="flex items-center gap-[17px]">
          <div
            aria-hidden="true"
            className="flex h-[95px] w-[67px] flex-none flex-col justify-between rounded-l-sm rounded-r-[5px] border-l-[3px] border-[#283d33] bg-[#34493f] px-2 py-3 font-serif text-[#e9e4cc] shadow-[3px_4px_0_#d8d8ca,5px_8px_13px_#34493f20]"
          >
            <small className="text-[8px] tracking-[0.06em]">{book.author.toUpperCase()}</small>
            <strong className="break-keep text-[14px] font-normal leading-snug">{title}</strong>
          </div>
          <div>
            <div className="text-[11px] tracking-[0.04em] text-muted">{t("readingRoom")}</div>
            <h1 className="my-[5px] text-[24px] font-bold tracking-[-1px]">{title}</h1>
            <p className="text-[13px] text-muted">{book.author}</p>
          </div>
        </div>
      </header>

      {user ? (
        <ThreadBody
          contentNo={book.contentNo}
          editions={book.editions.map((e) => ({
            id: e.id,
            publisher: e.publisher,
            language: e.language,
            format: e.format,
            totalPages: e.totalPages,
          }))}
          saved={
            savedRow
              ? {
                  editionId: savedRow.editionId,
                  progressType: savedRow.progressType as "PAGE" | "PERCENT",
                  currentPage: savedRow.currentPage,
                  currentPercent: savedRow.currentPercent,
                  status: savedRow.status as "READING" | "COMPLETED",
                }
              : null
          }
        >
          <p className="mx-6 mb-5 text-[10px] leading-relaxed text-muted">{tn("editionDifference")}</p>
        </ThreadBody>
      ) : (
        <>
          <p className="mx-6 mb-4 text-[13px] text-muted">{(await getTranslations("Progress"))("signInPrompt")}</p>
          {isDevMockAllowed() && <DevLogin />}
          <p className="mx-6 mb-5 text-[10px] leading-relaxed text-muted">{tn("editionDifference")}</p>
        </>
      )}
    </main>
  );
}
