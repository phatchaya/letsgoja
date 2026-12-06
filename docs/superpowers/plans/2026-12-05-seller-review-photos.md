# Seller Review Photos Implementation Plan

**Goal:** Allow sellers to attach up to ten review photos per offer and display them to buyers after approval.

**Architecture:** Store image objects in a private R2 bucket; store references in offer data and authorize reads using offer status and ownership. Uploads require seller session, CSRF, content validation and bounded size. Temporary objects require a cleanup strategy and ownership validation when saving offers.

**Tech stack:** Next.js route handlers, React, Cloudflare R2, PostgreSQL.

**Spec:** `docs/superpowers/specs/2026-12-05-seller-review-photos-design.md`

## Tasks

- [ ] Design and implement server-side image validation, ownership, temporary upload lifecycle and authorized retrieval; cover invalid content, limits, access control and abandoned uploads with tests.
- [ ] Extend offer save and snapshot handling to validate and persist image references without allowing other sellers' files.
- [ ] Add seller upload, preview, removal, failure handling and edit support; add buyer gallery to offer detail.
- [ ] Configure a private R2 bucket and production binding, validate locally, build and deploy; verify seller upload and buyer view after approval.
