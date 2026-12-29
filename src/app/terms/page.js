import ContactEmail from "../ContactEmail";
import { ASCI_LINE, SECTIONS, TERMS_DATE } from "./termsText";

export const metadata = {
  title: "Terms of Use, Risk Disclosure and Privacy | CreateCrypto",
  description: "CreateCrypto's Terms of Use, Risk Disclosure and Privacy Policy: non-custodial software, no advice, no liability for losses.",
};

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-[#040a07] text-emerald-50/90 px-4 py-10">
      <article className="mx-auto max-w-3xl">
        <a href="/" className="text-[13px] font-bold text-emerald-400 hover:text-emerald-300">← Back to CreateCrypto</a>
        <h1 className="mt-4 text-3xl sm:text-4xl font-black text-white leading-tight">Terms of Use, Risk Disclosure and Privacy Policy</h1>
        <p className="mt-2 text-[14px] text-emerald-200/60">Last updated {TERMS_DATE}</p>
        <div className="mt-5 rounded-2xl border border-amber-400/40 bg-amber-500/[0.07] p-4 text-[14px] leading-relaxed text-amber-50/90">
          <b className="text-amber-200">{ASCI_LINE}</b>
          <span className="block mt-2">
            <b className="text-amber-200">In short:</b> CreateCrypto is non-custodial software, not an exchange or adviser. You can lose everything. Nothing here is advice, information can be wrong,
            paid spots are ads, trades run on independent services, and CreateCrypto is not liable for any losses. You must be 18 or older and follow your own country's laws and taxes.
          </span>
        </div>
        <nav className="mt-6 grid gap-1 sm:grid-cols-2 text-[13.5px]">
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="text-emerald-300/80 hover:text-white">{s.title}</a>
          ))}
        </nav>
        {SECTIONS.map((s) => (
          <section key={s.id} id={s.id} className="mt-9 scroll-mt-6">
            <h2 className="text-xl font-black text-white">{s.title}</h2>
            {s.body.map((b, i) =>
              b.p ? (
                <p key={i} className="mt-3 text-[15px] leading-relaxed">{b.p}</p>
              ) : (
                <ul key={i} className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-relaxed marker:text-emerald-500">
                  {b.l.map((x, j) => <li key={j}>{x}</li>)}
                </ul>
              )
            )}
          </section>
        ))}
        <div className="mt-8 rounded-2xl border border-emerald-900/60 bg-[#08130e] p-4 text-[15px]">
          <ContactEmail className="text-emerald-100" label="Contact and grievances" />
        </div>
      </article>
    </main>
  );
}
