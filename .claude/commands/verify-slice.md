# Verify Current Slice
1. npx tsc --noEmit — fix ALL TypeScript errors
2. npm run lint — fix ALL lint errors
3. npm run test — ALL tests must pass
4. Check: any TODO/FIXME comments? Resolve them
5. Check: every new table has RLS policies?
6. Check: every API route validates with Zod?
7. Check: any `any` types? Replace with proper types
8. Check: all scheduled jobs have idempotency via job_runs?
9. Check: all AI outputs go through eval gates?
10. Report: what passed, what failed, what was fixed
