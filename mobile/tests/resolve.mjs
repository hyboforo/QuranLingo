// Lets the tests import the app's TypeScript as the app's bundler does: "./format" finds "./format.ts". Node runs the
// TypeScript itself (its types are stripped), so the tests need nothing installed.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (/^\.\.?\//.test(specifier) && !/\.[cm]?[jt]sx?$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
      throw error;
    }
  },
});
