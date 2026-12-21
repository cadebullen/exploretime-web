import { Big_Shoulders, Figtree } from "next/font/google";
import "./globals.css";
import AuthProvider from "@/components/AuthProvider";
import CloudSync from "@/components/CloudSync";

// Design system fonts: Big Shoulders for city names, titles and big numbers;
// Figtree for everything else. Google merged Big Shoulders Display into Big
// Shoulders, which has an optical size axis: large text gets the display cut
// automatically.
const display = Big_Shoulders({
  variable: "--font-big-shoulders",
  subsets: ["latin"],
  axes: ["opsz"],
  // Next.js has no size-matching data for Big Shoulders yet, so skip the
  // generated fallback (it only warns) and fall back to a narrow system font.
  adjustFontFallback: false,
  fallback: ["Arial Narrow", "system-ui", "sans-serif"],
});

// Figtree is a variable font: one file covers every weight.
const sans = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
});

export const metadata = {
  title: "ExploreTime",
  description: "Plan your trip, day by day.",
};

// Applies the saved light/dark choice before the page paints, so there's no
// flash of the wrong theme.
const themeScript = `try{var t=localStorage.getItem("exploretime-theme");if(t==="dark"||t==="light")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${display.variable} ${sans.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <AuthProvider>
          <CloudSync />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
