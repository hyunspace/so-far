import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "so far.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();

  return (
    <html lang={locale}>
      <body className="bg-outer text-ink antialiased">
        <NextIntlClientProvider>
          <div className="relative mx-auto min-h-dvh max-w-[480px] bg-bg">
            {children}
          </div>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
