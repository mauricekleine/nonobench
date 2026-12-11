const WOLKIE_LOGO_PATH =
  "M9 0h6v1h-6zM7 1h2v1h-2zM15 1h2v1h-2zM6 2h1v1h-1zM17 2h1v1h-1zM5 3h1v1h-1zM16 3h2v1h-2zM19 3h3v1h-3zM5 4h1v1h-1zM18 4h1v1h-1zM22 4h1v1h-1zM2 5h4v1h-4zM22 5h1v1h-1zM1 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h4v1h-4zM0 7h1v1h-1zM9 7h1v1h-1zM11 7h1v1h-1zM13 7h1v1h-1zM15 7h1v1h-1zM17 7h1v1h-1zM19 7h1v1h-1zM21 7h1v1h-1zM23 7h2v1h-2zM0 8h1v1h-1zM2 8h1v1h-1zM4 8h1v1h-1zM6 8h1v1h-1zM8 8h1v1h-1zM10 8h1v1h-1zM12 8h1v1h-1zM14 8h1v1h-1zM16 8h1v1h-1zM18 8h1v1h-1zM20 8h1v1h-1zM22 8h1v1h-1zM24 8h2v1h-2zM0 9h2v1h-2zM3 9h1v1h-1zM5 9h1v1h-1zM7 9h1v1h-1zM9 9h1v1h-1zM11 9h1v1h-1zM13 9h1v1h-1zM15 9h1v1h-1zM17 9h1v1h-1zM19 9h1v1h-1zM21 9h1v1h-1zM23 9h1v1h-1zM25 9h1v1h-1zM0 10h1v1h-1zM2 10h1v1h-1zM4 10h1v1h-1zM6 10h1v1h-1zM8 10h1v1h-1zM10 10h1v1h-1zM12 10h1v1h-1zM14 10h1v1h-1zM16 10h1v1h-1zM18 10h1v1h-1zM20 10h1v1h-1zM22 10h1v1h-1zM24 10h2v1h-2zM0 11h2v1h-2zM3 11h1v1h-1zM5 11h1v1h-1zM7 11h1v1h-1zM9 11h1v1h-1zM11 11h1v1h-1zM13 11h1v1h-1zM15 11h1v1h-1zM17 11h1v1h-1zM19 11h1v1h-1zM21 11h1v1h-1zM23 11h2v1h-2zM1 12h23v1h-23zM2 13h21v1h-21z";

export function HostedOnWolkie({ className }: { className?: string }) {
  return (
    <a
      href="https://wolkie.app"
      target="_blank"
      rel="noopener noreferrer"
      className={
        className ??
        "inline-flex items-center gap-2 text-muted-foreground transition-colors hover:text-foreground"
      }
    >
      <svg
        viewBox="0 0 26 14"
        width="26"
        height="14"
        fill="currentColor"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className="shrink-0"
      >
        <path d={WOLKIE_LOGO_PATH} />
      </svg>
      <span className="underline underline-offset-4">Hosted on Wolkie</span>
    </a>
  );
}
