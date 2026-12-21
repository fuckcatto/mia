# Architecture

## Approved stack
GitHub, TypeScript tooling, JSON catalogs, GitHub Actions, SHA-256,
JavaScript browser SDK. No mandatory accounts or dedicated backend.
Node 24 executes the erasable TypeScript directly; no compiler dependency
is installed in this initial release.

## Release lifecycle
1. Discover a candidate from its original developer or authorized distributor.
2. Record permission evidence and review code, assets and dependencies.
3. Obtain a self-contained authorized browser build.
4. Test launch, gameplay, and critical browser features in a clean environment.
5. Register an immutable version with its license and content checksums.
6. Verify and rebuild the catalog.
7. Publish reviewed packages with required notices. Preserve permitted versions
   while honoring license conditions and legitimate removal requests.

The repository is the source of truth for reviewed release manifests.
Complete and Select are views over a single release catalog. Stable numerical
versions are compared component by component; they appear once per collection.

## Future milestones
- Document an actual rights review and test an authorized third-party title.
- Add a reproducibility and browser runtime validation harness.
- Choose object storage and estimate real storage/traffic needs.
- Introduce upstream status monitoring for availability and preservation review.
- Publish a versioned SDK and integration documentation.
- Design the optional frontend after the library is useful.

This milestone performs no public network monitoring or automatic mirror
switching. Availability health and backups should handle legitimate source
outages and data loss, respect distribution rights and hosting policies,
and preserve ordinary access controls. No guarantee of permanent availability.

## Limitations
The initial verifier covers declared files, field validation and consistency of
manifests/collections. Checksums detect modifications but are not malware
scans or rights verification. It does not inspect HTML dependencies, prove
that a game is self-contained, or test game runtime. No concurrent
registration is supported, and storage is intended for a trusted local
repository. GitHub Actions is included but not yet run on a real remote.
