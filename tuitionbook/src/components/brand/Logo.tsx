/** The TuitionBook wordmark, matching the supplied logo lockup. */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span
        aria-hidden
        className="inline-block size-[0.22em] translate-y-[0.05em] rounded-[2px] bg-[#00FFB0] shadow-[0_0_10px_rgba(0,255,176,0.55)]"
      />
      <span className="font-sans font-extrabold tracking-[-0.02em] text-[#00FFB0]">
        TuitionBook
      </span>
    </span>
  );
}