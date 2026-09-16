const BrandLogo = ({
  size = "h-9 w-9",
  showText = true,
  textClass = "text-zinc-950 dark:text-zinc-100"
}) => (
  <span className="inline-flex shrink-0 items-center gap-2.5">
    <span className={`${size} overflow-hidden rounded-lg border border-zinc-200 bg-white p-0.5 shadow-sm dark:border-zinc-700`}>
      <img
        src="/favicon.png"
        alt="GigArmour"
        className="h-full w-full object-contain"
      />
    </span>
    {showText && (
      <span className={`text-[15px] font-bold tracking-tight ${textClass}`}>
        Gig<span className="text-[#ea580c]">Armour</span>
      </span>
    )}
  </span>
);

export default BrandLogo;
