import logo from '../assets/logo.svg?inline';

export function Logo() {
  const mask = `url("${logo}") center / contain no-repeat`;
  return (
    <span
      role="img"
      aria-label="reins"
      className="h-5 shrink-0 bg-github-text-primary"
      style={{ aspectRatio: '235.1 / 76', mask, WebkitMask: mask }}
    />
  );
}
