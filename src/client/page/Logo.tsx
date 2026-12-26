import logo from '../assets/horseshoe.svg?inline';

export function Logo() {
  const mask = `url("${logo}") center / contain no-repeat`;
  return (
    <span
      role="img"
      aria-label="reins"
      className="h-5 shrink-0 bg-github-text-primary"
      style={{ aspectRatio: '64 / 50.5', mask, WebkitMask: mask }}
    />
  );
}
