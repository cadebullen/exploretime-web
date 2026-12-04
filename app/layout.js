import { Big_Shoulders_Display, Figtree } from "next/font/google";
import "./globals.css";

// Design system fonts: Big Shoulders Display for city names, titles and big
// numbers; Figtree for everything else.
const display = Big_Shoulders_Display({
  variable: "--font-big-shoulders",
  subsets: ["latin"],
  weight: ["700", "800", "900"],
});

const sans = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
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
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
