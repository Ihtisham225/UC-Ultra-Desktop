import { printHead } from "@/lib/print-header";

/**
 * The store's heading on a print drawn by React — name, logo or both, as the
 * shop chose (lib/print-header). `children` draws the name the way that print
 * always did. ⚠️ COPIED verbatim to the desktop.
 */
export function PrintShopHeading({ name, ownLogo = null, logoClassName = "mx-auto mb-1 max-h-20 max-w-48 object-contain", children }: {
  name: string;
  ownLogo?: string | null;
  logoClassName?: string;
  children: React.ReactNode;
}) {
  const h = printHead(name, ownLogo);
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {h.logo && <img src={h.logo} alt={name} className={logoClassName} />}
      {h.name && children}
    </>
  );
}
