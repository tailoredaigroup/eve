const NCC_LOGO_URL =
  "https://res.cloudinary.com/dvvtcw1lq/image/upload/v1775130538/Team_Logo_no_background_nqm3bf.png";

interface NccLogoProps {
  /** Height in pixels (width auto-scales) */
  size?: number;
  className?: string;
}

export function NccLogo({ size = 32, className = "" }: NccLogoProps) {
  return (
    <img
      src={NCC_LOGO_URL}
      alt="NCC Clearinghouse"
      height={size}
      width={size}
      className={`flex-shrink-0 ${className}`}
      style={{
        objectFit: "contain",
        width: `${size}px`,
        height: `${size}px`,
        minWidth: `${size}px`,
        minHeight: `${size}px`,
        maxWidth: "none",
        flexShrink: 0,
      }}
    />
  );
}
