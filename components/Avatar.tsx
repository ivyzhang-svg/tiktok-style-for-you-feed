import { initials } from "@/lib/ui";
import { FadeImage } from "./FadeImage";

/** Round profile picture, with an initials fallback for users without an image. */
export function Avatar({
  name,
  image,
  size = 40,
  ringColor,
  className = "",
}: {
  name: string;
  image?: string;
  size?: number;
  /** Optional ring (used when avatars overlap) in the color of the surface behind. */
  ringColor?: string;
  className?: string;
}) {
  const style = {
    width: size,
    height: size,
    fontSize: size * 0.4,
    boxShadow: ringColor ? `0 0 0 2px ${ringColor}` : undefined,
  };

  if (image) {
    return <FadeImage src={image} alt="" style={style} className={`shrink-0 rounded-full object-cover ${className}`} />;
  }
  return (
    <span
      aria-hidden
      style={style}
      className={`inline-grid shrink-0 place-items-center rounded-full bg-white font-medium text-muted ${className}`}
    >
      {initials(name)}
    </span>
  );
}
