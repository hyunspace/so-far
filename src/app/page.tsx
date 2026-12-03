import { getTranslations } from "next-intl/server";

export default async function Home() {
  const t = await getTranslations();

  return (
    <main className="px-6 py-10">
      <h1 className="font-serif text-[27px] font-bold tracking-[-1.5px]">
        so far<span className="text-green-soft">.</span>
      </h1>
      <p className="mt-2 text-[13px] text-muted">{t("Brand.slogan")}</p>
      <p className="mt-6 text-[10px] leading-relaxed text-muted">
        {t("Notice.editionDifference")}
      </p>
    </main>
  );
}
