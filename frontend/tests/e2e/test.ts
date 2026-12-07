import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';

/** The `test` every spec uses: Playwright's own, plus closing the extra contexts a test opens. */
export const test = base.extend<{ closeOtherContexts: void }>({
  // Contexts a test opened itself (a second device, say) would otherwise stay open for the rest of the
  // worker and pile up. Playwright closes `context`; closing the others keeps their traces and failure
  // screenshots, which it collects as a context closes.
  closeOtherContexts: [
    async ({ browser, context }, provide) => {
      await provide();
      await Promise.all(
        browser
          .contexts()
          .filter((other) => other !== context)
          .map((other) => other.close()),
      );
    },
    { auto: true },
  ],
});
