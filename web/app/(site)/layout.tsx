import { Acces } from "../_landing/Acces";
import { Ambiance } from "../_landing/Ambiance";
import { Footer } from "../_landing/Footer";
import { Header } from "../_landing/Header";

/** Les pages publiques. Le tableau de bord (app/admin) a son propre cadre. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <main id="contenu">{children}</main>
      <Footer />
      <Acces />
      <Ambiance />
    </>
  );
}
