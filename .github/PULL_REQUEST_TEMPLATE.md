## What this changes

<!-- And why. The why is the part that is hard to recover from a diff later. -->

## Checks

- [ ] `npm run typecheck` is clean
- [ ] `npm test` passes
- [ ] `npm run build` is clean

## If it touches data or Google

- [ ] It does not widen an OAuth scope
- [ ] It does not send anything anywhere new (`connect-src` in `next.config.ts` is unchanged, or the change is explained above)
- [ ] Any answer in `src/lib/faq.ts` that this makes untrue has been updated in the same change
