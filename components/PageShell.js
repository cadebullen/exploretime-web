import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

// Header, page content and footer. Pass wide={false} for narrow forms.
export default function PageShell({ children, className = "", width = "max-w-[1280px] min-[1800px]:max-w-[1600px]" }) {
  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />
      <main className={`mx-auto w-full ${width} px-4 sm:px-8 pb-20 pt-10 ${className}`}>{children}</main>
      <Footer />
    </div>
  );
}
