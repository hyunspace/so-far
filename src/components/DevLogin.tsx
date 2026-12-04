"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

// Local development only: the page renders this when dev mocks are allowed.
export function DevLogin() {
  const t = useTranslations("Dev");
  const router = useRouter();
  const [nickname, setNickname] = useState("alice");
  const [failed, setFailed] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFailed(false);
    const res = await fetch("/api/v1/dev/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname }),
    });
    if (res.ok) router.refresh();
    else setFailed(true);
  }

  return (
    <form onSubmit={submit} className="mx-5 mb-5 rounded-[14px] border border-dashed border-line p-4">
      <p className="text-[12px] font-semibold">{t("title")}</p>
      <p className="mt-1 text-[11px] text-muted">{t("hint")}</p>
      <div className="mt-3 flex gap-2">
        <input
          aria-label={t("nickname")}
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-white px-3"
        />
        <button type="submit" className="min-h-11 rounded-lg bg-[#758a70] px-4 text-[12px] font-semibold text-white">
          {t("submit")}
        </button>
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-[11px] text-[#a14d3f]">
          {t("failed")}
        </p>
      )}
    </form>
  );
}
