# Private application documents

Apply the recruitment_cvs migration first. Only a non-preview stage with RECRUITMENT_CV_ENABLED=true provisions the dedicated private R2 bucket. Keep public access off. Preserve the bucket across updates. Do not disable the bucket while retaining documents.

Apply the recruitment_cv_quarantine migration too. To enable new uploads, configure RECRUITMENT_CV_SCAN_URL with an approved HTTPS scanner and supply RECRUITMENT_CV_SCAN_TOKEN as a deployment secret. Without them nothing is accepted and nothing new is released. Approve processing and retention with that provider first. The application does not run its own malware engine, rejects invalid headers or trailers and files over 2 MiB, and does not extract data from documents.

An upload is recorded as pending, stored in the private bucket and posted as a raw PDF with bearer authentication and the headers X-Scan-Id and X-Content-SHA256. No applicant names or IDs accompany it. Only a pending file can become clean, and only a clean file can be previewed, downloaded or copied into a data export. The scanner answers in one of two ways, or a bridge in front of it does:

- At once: status 200 with `{"verdict":"clean"}` or `{"verdict":"infected"}`.
- Later: status 202, then `POST /api/recruitment-cv-verdict` with `Authorization: Bearer <RECRUITMENT_CV_SCAN_TOKEN>` and `{"scanId","sha256","verdict"}`.

A timeout, error, redirect or any other reply leaves the file pending, and a recruiter can submit it again. A clean verdict more than 24 hours after submission is ignored. An infected verdict always wins, and repeats change nothing. A rejected file stays unreadable in the bucket until the document or the person is deleted. Downloads are refused if the stored bytes no longer match the scanned hash.

The applicant form remains gated by public intake settings. The recruitment panel previews, downloads and removes documents through scoped server functions. Remove the CV before deleting an application or workspace. The record is written before the file, so a stored file always has a record that deletion can find. Run node scripts/recruitment-cv-smoke.mjs with Node 24+ for the storage failures, and e2e/recruitment-cv.spec.ts with its simulated scanner. Verify live R2 access, scan policy and data retention in isolated staging before use.

## Scanner choice is open

The owner has not made the final choice (21 December 2026). Two candidates remain:

- **ClamAV in Cloudflare Containers.** It keeps applicant files with the current provider and needs Workers Paid. A cold start loads the signature database, so the first scan can exceed the current 15-second limit.
- **AWS GuardDuty Malware Protection for S3.** It scans objects in an S3 bucket and reports later through an object tag or EventBridge. It adds a provider and an AWS account.

Neither fits a verdict inside the upload request. Batch 7B therefore builds a provider-neutral quarantine: keep the CV unavailable while its scan is pending, release it only on an explicit clean verdict, and stay closed on every other status, a missing result or a timeout. It is tested with a simulated scanner and stays disabled until the owner chooses. With GuardDuty, only `NO_THREATS_FOUND` counts as clean, and the S3 copy is deleted after the verdict.
