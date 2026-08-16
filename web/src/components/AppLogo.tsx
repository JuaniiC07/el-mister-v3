// Logo "El Mister" reutilizable. El archivo vive en web/public/logo-sm.png.
// Con `aspect-ratio` se mantiene la proporción original (2816×1536).
export function AppLogo({
  className,
  imgClassName,
}: {
  className?: string;
  imgClassName?: string;
}) {
  return (
    <div className={className}>
      <img src="/logo-sm.png" alt="El Mister" className={`size-full object-cover object-center ${imgClassName ?? ""}`} />
    </div>
  );
}