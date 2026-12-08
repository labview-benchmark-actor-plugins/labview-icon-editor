# Inert inherited workflows

These are the original workflow bytes, moved from `.github/workflows` and given
the `.disabled` extension. They are evidence, not runnable or reusable examples.
Some retain unsafe original destinations and issue/push triggers.

Do not restore them while Actions are enabled. See
[`../manual-test/README.md`](../manual-test/README.md) for the approval,
all-ref audit, activation and rollback gates. The synthetic processor tests
verify every archived Git blob against the pre-processor default branch.
Only the reviewed replacement `manual-test.yml` may become active.
