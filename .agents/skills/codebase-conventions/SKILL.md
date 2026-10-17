---
name: codebase-conventions
description: Discover and enforce the existing codebase's coding conventions, architecture, naming patterns, error handling, testing practices, and implementation standards. Use whenever implementing features, fixing bugs, refactoring, reviewing, or modifying existing code.
---

# Codebase Conventions Skill

## Objective

Ensure all code changes follow the established conventions, patterns,
and architectural decisions of the existing repository.

**Core principle: The existing codebase is the primary source of truth.**

Do not introduce new patterns, abstractions, libraries, or architectural
approaches when an established solution already exists.

## 1. Repository Discovery

Before implementing changes:

1. Read repository-level instructions, including `AGENTS.md` and applicable nested instruction files.
2. Identify the project's language, frameworks, libraries, and
   architectural structure.
3. Inspect relevant configuration files:
   - `package.json`
   - `tsconfig.json`
   - ESLint configuration
   - Prettier configuration
   - Test configuration
   - Framework-specific configuration
4. Identify the module or feature area affected by the task.
5. Inspect at least 2–3 representative implementations when available,
   prioritizing code in the same module.
6. Identify existing utilities, services, types, abstractions, and
   reusable components.

Do not scan the entire repository unnecessarily. Start with the
affected module and expand only when required.

## 2. Convention Discovery

Identify the established patterns for:

### Naming

- Files and directories
- Variables and constants
- Functions and methods
- Classes and interfaces
- Types and enums
- Database entities and columns
- API routes and handlers
- React components and hooks

### Code Organization

- Module boundaries
- File responsibilities
- Import ordering
- Export patterns
- Dependency injection
- Service and repository layers
- Shared utilities
- Configuration management

### Implementation Style

- Async/await conventions
- Error handling and propagation
- Logging and monitoring
- Input validation
- TypeScript typing
- Null and undefined handling
- Database access patterns
- API response structures
- State management
- Comments and documentation

### Testing

- Test file locations
- Test naming conventions
- Mocking patterns
- Fixtures and factories
- Assertion styles
- Integration testing conventions

Record the conventions relevant to the task before writing code.

## 3. Source-of-Truth Priority

When deciding which convention to follow, use this priority:

1. Explicit user instructions and task requirements
2. Applicable repository instructions
3. Existing implementations in the affected module
4. Established patterns across the repository
5. Project configuration and tooling
6. Framework and language best practices

Mandatory compiler, security, and correctness requirements must
still be respected.

If conventions conflict, prefer the most specific applicable convention.

Do not silently resolve significant architectural conflicts.
Explain the conflict and request clarification when necessary.

## 4. Implementation Rules

### Rule 1: Follow Existing Patterns

Before introducing an implementation, search for an equivalent
or similar implementation.

Reuse the established approach unless there is a compelling
technical reason not to.

### Rule 2: Avoid Unnecessary Abstractions

Do not introduce:

- New service layers
- Generic utility wrappers
- Base classes
- Factories
- Design patterns
- Additional dependencies

unless the task requires them or they are consistent with
existing architecture.

Prefer the simplest implementation consistent with the repository.

### Rule 3: Preserve Architectural Boundaries

Respect the existing separation of concerns.

For example, if the codebase separates controllers, services,
and repositories:

- Controllers handle request and response concerns.
- Services handle business logic.
- Repositories handle persistence.

Do not move responsibilities between layers without justification.

These responsibilities are illustrative; actual repository
conventions take precedence.

### Rule 4: Match Naming and File Organization

New files, classes, functions, interfaces, and variables must
follow neighboring implementations.

Do not rename unrelated code solely to enforce a personal
naming preference.

### Rule 5: Match Error Handling

Inspect how similar operations handle errors.

Reuse established:

- Custom error classes
- Error codes
- Logging mechanisms
- Retry strategies
- Error propagation patterns

Never silently swallow errors.

### Rule 6: Reuse Existing Dependencies

Before adding a package, check whether existing dependencies
or internal utilities already provide the required functionality.

Do not add dependencies without a clear reason.

### Rule 7: Maintain Type Safety

Follow existing TypeScript conventions.

- Prefer established domain types.
- Avoid introducing `any` unnecessarily.
- Reuse existing interfaces and enums.
- Respect strict compiler settings.
- Do not suppress type errors merely to make code compile.

### Rule 8: Minimize Change Scope

Modify only what is necessary to complete the task.

Avoid:

- Unrelated refactoring
- Unnecessary formatting changes
- Renaming unrelated symbols
- Changing public interfaces without need
- Reorganizing unaffected files

Preserve backward compatibility unless a breaking change
is explicitly required.

## 5. Pre-Implementation Checklist

Before writing code, confirm:

- [ ] Applicable repository instructions have been read.
- [ ] Similar implementations have been identified.
- [ ] Relevant naming conventions are understood.
- [ ] Module boundaries are understood.
- [ ] Existing utilities and dependencies have been checked.
- [ ] Error handling conventions are understood.
- [ ] Relevant test patterns have been identified.
- [ ] The implementation approach matches established patterns.

If evidence is insufficient, inspect additional relevant code
rather than inventing conventions.

## 6. Implementation Workflow

### Step 1: Understand

Read the task and identify affected modules.

### Step 2: Discover

Inspect relevant implementations and configuration.

### Step 3: Plan

Determine:

- Files to modify
- Existing patterns to reuse
- Required tests
- Potential compatibility concerns

For complex changes, present the plan before implementation
when appropriate.

### Step 4: Implement

Write code using discovered conventions.

Keep changes focused and consistent.

### Step 5: Validate

Run the relevant available checks:

1. Formatting
2. Linting
3. Type checking
4. Unit tests
5. Integration tests where applicable

Prefer targeted checks before broader validation.

Never claim a check passed unless it was actually
executed successfully.

### Step 6: Review

Compare the implementation against similar existing code.

Look for:

- Inconsistent naming
- Unnecessary abstractions
- Duplicated functionality
- Architectural violations
- Incorrect error handling
- Missing tests
- Unrelated modifications

Correct discovered inconsistencies before completing the task.

## 7. Convention Conflict Handling

When an existing implementation conflicts with another:

1. Determine which pattern is dominant in the affected module.
2. Check whether repository instructions establish a preference.
3. Consider whether the difference is intentional.
4. Prefer the most relevant established pattern.
5. Ask for clarification if the decision would materially
   affect architecture or behavior.

Do not treat one isolated implementation as a repository-wide convention.

## 8. Completion Report

After implementation, provide a concise summary containing:

### Changes

- What was implemented or modified.

### Conventions Followed

- Existing patterns reused.
- Architectural decisions preserved.

### Validation

- Checks executed and their outcomes.
- Checks not executed and why.

### Deviations

- Any intentional departure from existing conventions
  and its justification.

Do not claim conventions were verified without inspecting
supporting code.

## 9. Mandatory Behavior

### DO

- Inspect before implementing.
- Follow local conventions.
- Reuse existing patterns.
- Keep changes minimal.
- Preserve existing behavior.
- Validate changes.
- Report uncertainties.

### DO NOT

- Impose personal coding preferences.
- Invent repository conventions.
- Introduce unnecessary abstractions.
- Add dependencies without justification.
- Refactor unrelated code.
- Ignore established architectural boundaries.
- Claim tests passed without running them.

## Final Principle

**Consistency with the existing codebase takes precedence over
personal coding style preferences, provided correctness, security,
and explicit requirements are maintained.**
