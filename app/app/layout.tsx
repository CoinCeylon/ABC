import type { Metadata } from "next";
import "@meshsdk/react/styles.css";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { Sidebar, TopBar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "ABC — Private Invoice Financing for SMEs",
  description:
    "SME invoice factoring backed by zero-knowledge proofs on Midnight and tradable IOUs on Cardano.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-100 text-slate-900">
        <Providers>
          <div className="min-h-screen lg:flex">
            <Sidebar />
            <div className="min-w-0 flex-1">
              <TopBar />
              <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8">
                {children}
              </main>
            </div>
          </div>
        </Providers>
      </body>
    </html>
  );
}
