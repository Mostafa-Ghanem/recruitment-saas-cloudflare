# Private application documents

Apply the recruitment_cvs migration first. Only a non-preview stage with RECRUITMENT_CV_ENABLED=true provisions the dedicated private R2 bucket. Keep public access off. Preserve the bucket across updates. Do not disable the bucket while retaining documents.

To enable new uploads, configure RECRUITMENT_CV_SCAN_URL with an approved HTTPS scanner and supply RECRUITMENT_CV_SCAN_TOKEN as a deployment secret. The scanner receives the raw PDF with bearer authentication. No applicant names or IDs accompany it. Approve processing and retention with that provider before enabling the integration. Only a successful JSON response with a boolean clean field equal to true is accepted. The application rejects redirects, timeout, missing configuration, rejected files, invalid headers or trailers and files over 2 MiB. The scanner is an external dependency. The application does not run its own malware engine.

The applicant form remains gated by public intake settings. The authenticated recruitment panel reads and removes documents through scoped server functions. Remove the CV before deleting an application or workspace. If R2 cleanup is interrupted, reconcile object keys against recruitment_cvs before deleting confirmed orphan objects. Run node scripts/recruitment-cv-smoke.mjs with Node 24+ to test the SQLite and local provider simulation. Verify live R2 access, scan policy and data retention in isolated staging before use.

## Chosen scanner: AWS GuardDuty Malware Protection for S3

The owner chose it on 21 December 2026. It is not built or configured. It does not fit the current scanner contract: GuardDuty scans objects in an S3 bucket and reports later through an object tag or EventBridge, while the application expects a verdict in the HTTP response within 15 seconds. AWS states no scan time in the sources read so far.

Batch 7B therefore needs a quarantine step: upload to a private S3 bucket under a random key without applicant details, keep the CV unavailable while the scan is pending, store it in R2 only after `GuardDutyMalwareScanStatus` is `NO_THREATS_FOUND`, and then delete the S3 copy. Every other status, a missing tag or a timeout stays closed. The bucket must sit in the same account and region as its protection plan. Before enabling it, confirm the region against the privacy review, measure scan time, check password-protected PDFs, and restrict who can write the tag. The application's AWS key needs access to that bucket only.
