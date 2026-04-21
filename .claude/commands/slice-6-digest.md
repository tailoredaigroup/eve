# Slice 6: Weekly Ownership Digest

Read docs/intelligence-build-plan.md section "Slice 6" and execute it.

## Steps:
1. Create migration for weekly_digests table
2. Implement digest generation job as POST /api/jobs/generate-digest
3. Implement the digest template with real data queries
4. Apply eval gates to digest content
5. Send via Resend to admin users
6. Save to weekly_digests table
7. Display most recent digest on dashboard (optional in-app mirror)
8. Set up Cloudflare Cron Trigger for Monday 6:30 AM EST
9. Write all specified tests (minimum 10)
10. Run verify-slice.md when done

## Critical Rules:
- Every number in the digest verified against queries. No fabricated stats.
- Context notes referenced and accounted for (e.g., agent on leave excluded from negative commentary).
- Confidence note present if < 90 days of data.
- Job idempotency: duplicate run does not send duplicate email.
- Email to admin users only.
