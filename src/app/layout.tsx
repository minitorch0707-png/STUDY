import type { Metadata, Viewport } from "next";
import "@fontsource-variable/wix-madefor-display/index.css";
import "@fontsource-variable/wix-madefor-text/index.css";
import "./globals.css";
import { AppShell } from "@/components/shell";
import { ToastProvider } from "@/components/overlay";
import { UpgradeDialog } from "@/components/pro";


export const metadata: Metadata = {
  icons: { icon: "/brand/mark.svg", apple: "/brand/mark.png" },
  title: { default: "LectureLab", template: "%s · LectureLab" },
  description: "Turn your lectures into lessons, practice exams and flashcards, with a private, local AI tutor.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1b1d26" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1d26" },
  ],
};

// Applies the saved theme before first paint (prevents a white flash in dark mode).
const themeScript = `try{var t=localStorage.getItem('ll-theme')||'dark';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);var l=localStorage.getItem('ll-look');if(l==='neon'||l==='aurora'){d=true;document.documentElement.classList.add('look-'+l)}if(localStorage.getItem('ll-contrast')==='1')document.documentElement.classList.add('high-contrast');if(localStorage.getItem('ll-shades')==='1')document.documentElement.classList.add('margin-shades');if(d)document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* Maths formulas (KaTeX), bundled with the app: see scripts/vendor-assets.mjs */}
        <link rel="stylesheet" href="/vendor/katex/katex.min.css" />
      </head>
      <body className="min-h-full font-sans">
        <ToastProvider>
          <AppShell>{children}</AppShell>
          <UpgradeDialog />
        </ToastProvider>
      </body>
    </html>
  );
}
