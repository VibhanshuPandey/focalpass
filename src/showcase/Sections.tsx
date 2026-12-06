/**
 * The page's end after the tour (showcase v2: the figures and "Your turn" are on the cinema screen): the
 * signature, and the full cinema for anyone who wants every control. Occam: nothing else to do here.
 */
export function Sections() {
  return (
    <div className="bg-[#0b0d12] text-white">
      <footer data-testid="signature" className="border-t border-white/10 py-10 text-sm text-white/55">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-5 sm:flex-row sm:items-center sm:justify-between md:px-10">
          <span>Built by Vibhanshu Pandey</span>
          <span className="flex gap-6">
            <a href="/cinema" className="text-white/75 underline decoration-white/30 underline-offset-4 hover:text-white">
              Open the full cinema
            </a>
            <a href="https://vibhanshupandey.com" className="text-white/75 underline decoration-white/30 underline-offset-4 hover:text-white">
              vibhanshupandey.com
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
