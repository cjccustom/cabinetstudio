# 6.6b closeout: outputs without component choices, against the prior commit

These outputs were produced at the prior commit, 31966b9 (6.6a, before 6.6b), in a temporary worktree, and at the 6.6b closeout code:
- for each table: parts, estimate, checks, scope wording and engineering;
- for each case piece: parts, estimate, checks, scope wording, construction and engineering;
- the quote totals of a job holding them all.

**Fixtures (fictional), none with component choices:**
- **Tables:** a walnut table on square legs; a white oak table with tapered legs, an H stretcher, a slatted shelf and breadboard ends; a cherry trestle table; a walnut bench.
- **Case pieces:** a paint-grade dresser, a stain-grade cherry dresser, a solid walnut sideboard, a stain-grade white oak nightstand.

**Result:** byte-identical. Each 148,024 bytes of JSON, SHA-256 beginning 70e8227f5fd335b7.

**Method:**
1. `git worktree add --detach <tmp> 31966b9`.
2. Bundle the same script against each tree and run it.
3. `cmp` the two outputs.
4. Remove the worktree.

## Final closeout (6eed2e3) against the previous checkpoint 06eb96c

The same script and fixtures were compared with 06eb96c in a temporary worktree.

**Everything is byte-identical,** including all estimates and the quote totals, except the deliberate release gate on the older solid sideboard, which has no construction method chosen:
- its checks gain "Choose how this solid piece is built";
- its construction's `notDetailed` gains "The solid-wood construction method isn’t chosen";
- its engineering `ready` goes from true to false.
