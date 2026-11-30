import { DataProvider, usePlayer } from "./data";
import { ROUTES, useHashRoute } from "./router";
import { Slot } from "./slots";

function Header() {
  const player = usePlayer();
  return (
    <header className="border-b border-border bg-surface/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <h1 className="font-display text-2xl font-bold tracking-wider text-text">
          MyPl<span className="text-corroborated">(ai)</span>yer
        </h1>
        <dl className="flex items-center gap-4 font-mono text-sm">
          <div className="flex items-baseline gap-1.5">
            <dt className="text-xs uppercase tracking-widest text-text-muted">OVR</dt>
            <dd className="text-lg font-semibold text-verified" data-testid="header-ovr">
              {player.ovr}
            </dd>
          </div>
          <div className="flex items-baseline gap-1.5">
            <dt className="text-xs uppercase tracking-widest text-text-muted">LVL</dt>
            <dd className="text-lg font-semibold text-corroborated" data-testid="header-level">
              {player.level}
            </dd>
          </div>
        </dl>
      </div>
    </header>
  );
}

function NavBar({ activePath }: { activePath: string }) {
  return (
    <nav aria-label="Primary" className="sticky top-0 z-10 border-b border-border bg-bg/90 backdrop-blur">
      <ul className="mx-auto grid max-w-6xl grid-cols-5 gap-1 px-2 py-2 sm:px-4">
        {ROUTES.map((r) => {
          const active = r.path === activePath;
          return (
            <li key={r.path} className="min-w-0">
              <a
                href={`#${r.path}`}
                aria-current={active ? "page" : undefined}
                className={[
                  "block truncate rounded-md px-1 py-2 text-center font-display text-xs font-semibold uppercase tracking-wide sm:text-sm sm:tracking-widest",
                  active
                    ? "bg-surface-raised text-verified shadow-[var(--shadow-glow-verified)]"
                    : "text-text-muted hover:bg-surface hover:text-text",
                ].join(" ")}
              >
                {r.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Shell() {
  const { route } = useHashRoute();
  return (
    <div className="min-h-screen">
      <Header />
      <NavBar activePath={route.path} />
      <main className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6">
        {route.slots.map((folder) => (
          <Slot key={`${route.path}:${folder}`} folder={folder} />
        ))}
      </main>
    </div>
  );
}

export function App() {
  return (
    <DataProvider>
      <Shell />
    </DataProvider>
  );
}
