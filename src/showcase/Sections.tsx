import { FACTS } from "./facts";

type Props = { display: string; onTurn(): void };

/**
 * Below the tour: why it matters (three sourced figures), your turn (hand the hall back), the signature.
 * Proximity: figure, label and source sit together; Prägnanz: three equal blocks; Fitts: the one action is a
 * 48 px button, full width on phones; Occam: no form, no pricing, nothing else to do here.
 */
export function Sections({ display, onTurn }: Props) {
  return (
    <div className="bg-[#0b0d12] text-white">
      {/* soft edge where the pinned hall scrolls away into the flat sections */}
      <div aria-hidden className="pointer-events-none relative z-10 -mt-32 h-32 bg-gradient-to-b from-transparent to-[#0b0d12]" />
      <section data-testid="why" className="mx-auto max-w-5xl px-5 py-24 md:px-10 md:py-32">
        <h2 className="text-xs font-medium tracking-[0.2em] text-white/70 uppercase">What other view-from-seat products have measured</h2>
        <ul className="mt-8 grid gap-10 md:grid-cols-3 md:gap-8">
          {FACTS.map((f) => (
            <li key={f.url} data-testid="fact" className="border-t border-white/15 pt-6">
              <p className={`${display} text-6xl font-extrabold tracking-tight text-[#f5c542]`}>{f.figure}</p>
              <p className="mt-2 text-lg text-white/90">{f.label}</p>
              <p className="mt-3 text-sm leading-6 text-white/55">
                &ldquo;{f.quote}&rdquo;{" "}
                <a href={f.url} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap underline decoration-white/30 underline-offset-4 hover:text-white">
                  {f.source}
                </a>
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-14 max-w-2xl text-lg leading-8 text-white/80">
          FocalPass adds a score for every seat, works on your phone, and shows recliners and wheelchair spaces.
        </p>
      </section>

      <section className="mx-auto max-w-5xl px-5 pb-24 md:px-10 md:pb-32">
        <h2 className={`${display} text-5xl font-extrabold tracking-wide uppercase md:text-6xl`}>Your turn</h2>
        <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8">
          <button
            type="button"
            onClick={onTurn}
            className="h-12 w-full rounded-full bg-[#f4ecde] px-8 text-base font-semibold text-[#0b0d12] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f4ecde] sm:w-auto"
          >
            Pick any seat
          </button>
          <a href="/cinema" className="text-center text-base text-white/75 underline decoration-white/30 underline-offset-4 hover:text-white">
            Open the full cinema
          </a>
        </div>
      </section>

      <footer data-testid="signature" className="border-t border-white/10 py-10 text-sm text-white/55">
        <div className="mx-auto flex max-w-5xl flex-col gap-1 px-5 sm:flex-row sm:justify-between md:px-10">
          <span>Built by Vibhanshu Pandey</span>
          <a href="https://vibhanshupandey.com" className="text-white/75 underline decoration-white/30 underline-offset-4 hover:text-white">
            vibhanshupandey.com
          </a>
        </div>
      </footer>
    </div>
  );
}
