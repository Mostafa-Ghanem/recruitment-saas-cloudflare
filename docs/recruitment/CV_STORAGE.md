# Private application documents

Apply the recruitment_cvs migration first. Only a non-preview stage with RECRUITMENT_CV_ENABLED=true provisions the dedicated private R2 bucket. Keep public access off. Preserve the bucket across updates. Do not disable the bucket while retaining documents.

To enable new uploads, configure RECRUITMENT_CV_SCAN_URL with an approved HTTPS scanner and supply RECRUITMENT_CV_SCAN_TOKEN as a deployment secret. The scanner receives the raw PDF with bearer authentication. No applicant names or IDs accompany it. Approve processing and retention with that provider before enabling the integration. Only a successful JSON response with a boolean clean field equal to true is accepted. The application rejects redirects, timeout, missing configuration, rejected files, invalid headers or trailers and files over 2 MiB. The scanner is an external dependency. The application does not run its own malware engine.

The applicant form remains gated by public intake settings. The authenticated recruitment panel reads and removes documents through scoped server functions. Remove the CV before deleting an application or workspace. If R2 cleanup is interrupted, reconcile object keys against recruitment_cvs before deleting confirmed orphan objects. Run node scripts/recruitment-cv-smoke.mjs with Node 24+ to test the SQLite and local provider simulation. Verify live R2 access, scan policy and data retention in isolated staging before use.

## Scanner choice is open

The owner has not made the final choice (21 December 2026). Two candidates remain:

- **ClamAV in Cloudflare Containers.** It keeps applicant files with the current provider and needs Workers Paid. A cold start loads the signature database, so the first scan can exceed the current 15-second limit.
- **AWS GuardDuty Malware Protection for S3.** It scans objects in an S3 bucket and reports later through an object tag or EventBridge. It adds a provider and an AWS account.

Neither fits a verdict inside the upload request. Batch 7B therefore builds a provider-neutral quarantine: keep the CV unavailable while its scan is pending, release it only on an explicit clean verdict, and stay closed on every other status, a missing result or a timeout. It is tested with a simulated scanner and stays disabled until the owner chooses. With GuardDuty, only `NO_THREATS_FOUND` counts as clean, and the S3 copy is deleted after the verdict.
