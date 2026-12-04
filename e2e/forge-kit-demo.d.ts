// Les types de la démo filmée de forge-kit, qui est écrite en JavaScript sans déclarations.
declare module "forge-kit/lib/demo.mjs" {
  import type {
    Locator,
    Page,
    PlaywrightTestArgs,
    PlaywrightTestOptions,
    PlaywrightWorkerArgs,
    PlaywrightWorkerOptions,
    TestType,
  } from "@playwright/test";

  export const test: TestType<
    PlaywrightTestArgs & PlaywrightTestOptions,
    PlaywrightWorkerArgs & PlaywrightWorkerOptions
  >;
  export const expect: (typeof import("@playwright/test"))["expect"];
  export const VIDEO: PlaywrightTestOptions["video"];
  export const DUREES: { carton: number; etape: number; fin: number };
  export function etape<T>(
    page: Page,
    titre: string,
    fn: () => Promise<T> | T,
  ): Promise<T>;
  export function montrer(page: Page, ...locators: Locator[]): Promise<void>;
}
