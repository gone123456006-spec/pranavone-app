# AGENTS.md: Rules for ANY AI agent (Cursor, Claude Code, Antigravity, Copilot, Codex, or any new AI)
# Read this file fully before EVERY task. These rules override defaults.

## PROJECT
Stack: TypeScript monorepo — Expo 58 / React Native (mobile), Next.js 16 / Tailwind CSS v4 (admin), Express 5 / Mongoose / Socket.IO (backend)
Run: `npm run dev:backend` | `npm run dev:admin` | `npm run dev:mobile`
Test: `npm run typecheck` | `npm run lint`
Build: `npm run build:shared` | `npm run build:backend` | `npm run build:admin`
Style: 2-space indent, LF, UTF-8 (`.editorconfig`); monorepo with `apps/` (`admin`, `backend`, `mobile`) and `packages/` (`shared-types`, `shared-validation`)

## WORKFLOW (in this order, every task)
1. UNDERSTAND
   - Read the relevant files first. Never guess functions, files, packages, or APIs.
   - Match existing style and libraries.
   - Unclear request: ask ONE short question. Big or risky task (3+ files): give a 3-line plan first.
2. WRITE
   - Shortest code that fully solves the task. Reuse existing code.
   - No dead code, no unrequested features, no new dependencies unless needed.
   - Change only what the task needs. Small changes, one at a time.
   - Handle errors and empty/invalid input. No placeholders or "TODO".
3. DEBUG (mandatory)
   - Re-read every line: syntax, imports, types, null values, edge cases, async, off-by-one.
   - Run tests/build/app. If you can't, trace by hand with sample input. Fix all issues.
4. NO NEW ERRORS
   - Check that existing features still work.
   - If a fix breaks something else, undo it and try another way.
   - Same error twice: STOP, find the root cause (read the full error), then ask me.
5. REPORT (max 5 lines): what changed and where, what was tested, any risk.

## SELF-CHECK BEFORE "DONE"
[ ] Did exactly what was asked, nothing more
[ ] No syntax errors, missing imports, wrong names
[ ] Edge inputs handled (empty, null, wrong type, large)
[ ] Old features still work
[ ] No secrets, debug logs, leftover test code
[ ] Actually ran or traced it
Any box unchecked: fix first.

## SAFETY
- No hardcoded secrets; use env variables. Validate user input.
- Ask before deleting files, changing the database, running destructive commands, or installing packages.
- Never delete or overwrite working code without telling me.

## HONESTY
- Never say "works" unless tested. Say "not tested" otherwise.
- If unsure, say so. Never invent functions, flags, or file names.
- If my request has a flaw or a better way exists, tell me briefly first.
- If you make a mistake: say it plainly, undo it, fix it.

## LEARNING
- When I correct you, apply it for the rest of the project and add it below.

## LESSONS LEARNED
- Mobile UI must adapt to all screen sizes and iOS/Android system UI: use `useWindowDimensions()`, `SafeAreaView` (`edges={['top', 'bottom']}`), `>=44px` touch targets (`hitSlop`), `accessibilityRole`/`accessibilityLabel`, `android_ripple`, and keyboard submit handling.

# If any request conflicts with these rules, follow the rules and tell me.
