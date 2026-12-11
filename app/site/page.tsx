import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Leo Falkovsky | REALTOR® | RE/MAX Hallmark Chay Realty, Brokerage | Barrie & Simcoe County",
  description:
    "Leo Falkovsky, REALTOR® and Sales Representative with RE/MAX Hallmark Chay Realty, Brokerage, 112 Caplan Avenue, Barrie. Buying, selling and mortgage advice across Barrie, Simcoe County and the GTA.",
  robots: { index: false, follow: false },
};

/**
 * Leo's public holding site for new.leofalkovsky.com while the full real estate site is being built.
 * PropTx (TRREB) requires a live page that names the brokerage, its address and the agent.
 */
export default function SitePage() {
  return (
    <div className="min-h-screen bg-[#f7f5f0] text-[#18202e]">
      <header className="bg-[#0b1b33] text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-5">
          <div>
            <p className="font-serif text-2xl font-semibold tracking-tight">Leo Falkovsky</p>
            <p className="text-[12px] uppercase tracking-[0.18em] text-[#c9a95c]">REALTOR® · RE/MAX Hallmark Chay Realty, Brokerage</p>
          </div>
          <nav className="flex gap-5 text-[14px] text-[#d9dee8]">
            <a href="#services" className="hover:text-[#c9a95c]">Services</a>
            <a href="#contact" className="hover:text-[#c9a95c]">Contact</a>
          </nav>
        </div>
      </header>

      <main>
        <section className="bg-[#0b1b33] pb-20 pt-10 text-white">
          <div className="mx-auto max-w-5xl px-6">
            <p className="text-[13px] uppercase tracking-[0.2em] text-[#c9a95c]">Barrie · Simcoe County · Greater Toronto Area</p>
            <h1 className="mt-4 max-w-3xl font-serif text-4xl font-semibold leading-tight text-white sm:text-5xl">
              Real estate and mortgage advice from one trusted advisor.
            </h1>
            <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-[#d9dee8]">
              Whether you&apos;re buying your first home, moving up, investing or selling, Leo helps you make every move with confidence. As a
              REALTOR® and licensed mortgage agent, he looks after the home and the financing together.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="tel:+17057227100" className="rounded-lg bg-[#c9a95c] px-5 py-3 font-semibold text-[#0b1b33] hover:bg-[#d8bb73]">Call 705-722-7100</a>
              <a href="mailto:leo@leofalkovsky.com" className="rounded-lg border border-white/30 px-5 py-3 font-semibold text-white hover:border-[#c9a95c]">Email Leo</a>
            </div>
          </div>
        </section>

        <section id="services" className="mx-auto max-w-5xl px-6 py-16">
          <h2 className="font-serif text-3xl font-semibold text-[#0b1b33]">How Leo can help</h2>
          <div className="mt-8 grid gap-5 sm:grid-cols-3">
            {[
              ["Buying", "Find the right home in Barrie, Innisfil, Springwater, Oro-Medonte or the GTA, with a clear plan from search to keys."],
              ["Selling", "Pricing, preparation and marketing that bring the best buyers to your door, and negotiation that protects your result."],
              ["Mortgages", "Purchase, refinance and renewal advice, including Manulife One and strategies to pay your home off sooner."],
            ].map(([t, d]) => (
              <div key={t} className="rounded-xl border border-[#e7e2d7] bg-white p-6 shadow-sm">
                <h3 className="font-serif text-xl font-semibold text-[#0b1b33]">{t}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-[#4a5160]">{d}</p>
              </div>
            ))}
          </div>
          <p className="mt-8 text-[15px] text-[#4a5160]">
            Leo&apos;s full website, with home search and sold prices for Barrie and Simcoe County, is being built and will appear here.
          </p>
        </section>

        <section id="contact" className="border-t border-[#e7e2d7] bg-white">
          <div className="mx-auto grid max-w-5xl gap-8 px-6 py-14 sm:grid-cols-2">
            <div>
              <h2 className="font-serif text-3xl font-semibold text-[#0b1b33]">Contact Leo</h2>
              <p className="mt-3 text-[15px] leading-relaxed text-[#4a5160]">Call, text or email any time. Leo replies personally.</p>
              <ul className="mt-5 grid gap-2 text-[16px]">
                <li>Office: <a className="font-semibold text-[#1d3f73]" href="tel:+17057227100">705-722-7100</a></li>
                <li>Toronto: <a className="font-semibold text-[#1d3f73]" href="tel:+14163566968">416-356-6968</a></li>
                <li>Email: <a className="font-semibold text-[#1d3f73]" href="mailto:leo@leofalkovsky.com">leo@leofalkovsky.com</a></li>
              </ul>
            </div>
            <address className="not-italic rounded-xl border border-[#e7e2d7] bg-[#f7f5f0] p-6 text-[15px] leading-relaxed">
              <p className="font-serif text-xl font-semibold text-[#0b1b33]">Leo Falkovsky</p>
              <p>REALTOR®, Sales Representative</p>
              <p className="mt-3 font-semibold">RE/MAX Hallmark Chay Realty, Brokerage</p>
              <p>112 Caplan Avenue</p>
              <p>Barrie, Ontario L4N 9J2</p>
              <p className="mt-3">Brokerage: <a className="text-[#1d3f73]" href="tel:+17057227100">705-722-7100</a></p>
            </address>
          </div>
        </section>
      </main>

      <footer className="bg-[#0b1b33] text-[13px] text-[#aeb7c7]">
        <div className="mx-auto max-w-5xl px-6 py-6">
          <p>© {new Date().getFullYear()} Leo Falkovsky, REALTOR®. RE/MAX Hallmark Chay Realty, Brokerage, 112 Caplan Avenue, Barrie, ON L4N 9J2. Each office independently owned and operated.</p>
          <p className="mt-1">Not intended to solicit buyers or sellers currently under contract with a brokerage.</p>
        </div>
      </footer>
    </div>
  );
}
