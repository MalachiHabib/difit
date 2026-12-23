// Part of the page, so it can't go missing when the server is down.
import logo from '../assets/logo.svg?inline';

/** Shows the reins logo. It's a mask, so it takes the page's theme and not the system's. */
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
