import '@testing-library/jest-dom/vitest'

// jsdom tidak punya ResizeObserver; Popover Chakra (floating-ui) memakainya untuk penempatan.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
}
