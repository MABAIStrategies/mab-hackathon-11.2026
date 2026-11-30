/* eslint-disable react-hooks/static-components -- lazy components are cached per loader (see lazyCache), so they are stable across renders. */
import { Component, Suspense, lazy, type ComponentType, type ErrorInfo, type ReactNode } from "react";

export type SlotModule = { default?: ComponentType };
export type SlotLoader = () => Promise<SlotModule>;
export type SlotLoaders = Record<string, SlotLoader>;

/**
 * Lazy discovery of feature lanes. A missing src/features/<lane>/index.tsx simply has no entry,
 * so lanes can merge in any order without breaking build or typecheck.
 */
export const SLOT_LOADERS: SlotLoaders = import.meta.glob("../features/*/index.tsx") as SlotLoaders;

function loaderFor(folder: string, loaders: SlotLoaders): SlotLoader | undefined {
  return loaders[`../features/${folder}/index.tsx`];
}

// React.lazy components must be stable across renders, so cache them per loader function.
const lazyCache = new WeakMap<SlotLoader, ComponentType>();

function lazySlot(loader: SlotLoader): ComponentType {
  let cached = lazyCache.get(loader);
  if (!cached) {
    cached = lazy(async () => {
      const mod = await loader();
      if (typeof mod.default !== "function" && typeof mod.default !== "object") {
        throw new Error("Slot module has no default export");
      }
      return { default: mod.default as ComponentType };
    });
    lazyCache.set(loader, cached);
  }
  return cached;
}

export function ComingOnline({ folder }: { folder: string }) {
  return (
    <section
      data-testid={`slot-placeholder-${folder}`}
      className="rounded-[var(--radius-card)] border border-dashed border-border bg-surface/60 p-6 text-center"
    >
      <p className="font-display text-xl font-semibold tracking-wide text-text-muted">Coming online…</p>
      <p className="mt-1 font-mono text-xs text-self-claimed">features/{folder}</p>
    </section>
  );
}

interface BoundaryProps {
  folder: string;
  children: ReactNode;
}

class SlotBoundary extends Component<BoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn(`[slot:${this.props.folder}] failed to render`, error, info.componentStack);
  }

  override render() {
    return this.state.failed ? <ComingOnline folder={this.props.folder} /> : this.props.children;
  }
}

/** Renders src/features/<folder>/index.tsx's default export, or "Coming online…" if absent or broken. */
export function Slot({ folder, loaders = SLOT_LOADERS }: { folder: string; loaders?: SlotLoaders }) {
  const loader = loaderFor(folder, loaders);
  // lazySlot() returns a cached, stable component per loader, so nothing new is created per render.
  const Feature = loader ? lazySlot(loader) : null;
  if (!Feature) return <ComingOnline folder={folder} />;
  return (
    <SlotBoundary folder={folder}>
      <Suspense fallback={<ComingOnline folder={folder} />}>
        <Feature />
      </Suspense>
    </SlotBoundary>
  );
}
