import Link from "next/link";

/** Placeholder landing until the pitch site is designed: one message, one action (Hick's law). */
export default function Home() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-[#0b0d12] px-6 text-center text-white">
      <h1 className="text-5xl font-semibold tracking-tight sm:text-6xl">FocalPass</h1>
      <p className="max-w-md text-lg text-white/70">See the view from your seat before you book.</p>
      <Link
        href="/cinema"
        className="inline-flex h-12 items-center rounded-full bg-white px-7 text-base font-semibold text-[#0b0d12] transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
      >
        Open the cinema
      </Link>
    </main>
  );
}
